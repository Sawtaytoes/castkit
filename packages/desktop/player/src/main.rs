//! CastKit's Music Assistant player: a Sendspin player with no window, started
//! and watched by the desktop app. It reads commands from stdin, reports events
//! on stdout, logs to stderr, and exits when stdin closes, so it can never
//! outlive the app that started it.

mod connection;
mod messages;
mod outputs;

use messages::{send, Command, Event, Settings};
use std::cell::RefCell;
use std::future::Future;
use std::pin::Pin;
use std::rc::Rc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::sync::mpsc;

const FIRST_RETRY: Duration = Duration::from_secs(1);
const LONGEST_RETRY: Duration = Duration::from_secs(15);
/// A connection that held this long was good, so the next retry is quick.
const SETTLED_AFTER: Duration = Duration::from_secs(30);

fn next_retry(retry: Duration, connected_for: Duration) -> Duration {
    if connected_for >= SETTLED_AFTER {
        FIRST_RETRY
    } else {
        (retry * 2).min(LONGEST_RETRY)
    }
}

/// Stay connected, trying again for as long as this future is polled.
async fn keep_connected(settings: Rc<RefCell<Settings>>, mut delays: mpsc::UnboundedReceiver<u16>) {
    let mut retry = FIRST_RETRY;
    loop {
        send(&Event::Connecting);
        let started = Instant::now();
        let message = connection::run(&settings, &mut delays).await;
        retry = next_retry(retry, started.elapsed());
        send(&Event::Failed { message });
        tokio::time::sleep(retry).await;
        // The settings already hold a delay changed while disconnected.
        while delays.try_recv().is_ok() {}
    }
}

/// The player's connection. Dropping it closes the connection and the output.
struct Running {
    connection: Pin<Box<dyn Future<Output = ()>>>,
    delays: mpsc::UnboundedSender<u16>,
    settings: Rc<RefCell<Settings>>,
}

impl Running {
    fn start(settings: Settings) -> Self {
        let (delays, receiver) = mpsc::unbounded_channel();
        let settings = Rc::new(RefCell::new(settings));
        Self {
            connection: Box::pin(keep_connected(Rc::clone(&settings), receiver)),
            delays,
            settings,
        }
    }

    fn restart(self) -> Self {
        let settings = self.settings.borrow().clone();
        // Close the old connection before the new one uses the same player id.
        drop(self);
        Self::start(settings)
    }

    fn set_delay(&self, delay_ms: u16) {
        self.settings.borrow_mut().delay_ms = delay_ms;
        let _ = self.delays.send(delay_ms);
    }
}

fn handle(command: Command, running: Option<Running>) -> Option<Running> {
    match command {
        Command::Connect { settings } => {
            drop(running);
            Some(Running::start(settings))
        }
        Command::Reconnect => running.map(Running::restart),
        Command::SetDelay { delay_ms } => {
            if let Some(running) = &running {
                running.set_delay(delay_ms);
            }
            running
        }
        Command::ListOutputs => {
            match outputs::list() {
                Ok(outputs) => send(&Event::Outputs { outputs }),
                Err(message) => log::warn!("{message}"),
            }
            running
        }
    }
}

#[tokio::main]
async fn main() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("warn"))
        .target(env_logger::Target::Stderr)
        .init();
    let mut lines = BufReader::new(tokio::io::stdin()).lines();
    let mut running: Option<Running> = None;
    loop {
        let line = match &mut running {
            Some(current) => tokio::select! {
                line = lines.next_line() => line,
                () = &mut current.connection => continue,
            },
            None => lines.next_line().await,
        };
        let Ok(Some(line)) = line else {
            break;
        };
        match serde_json::from_str(&line) {
            Ok(command) => running = handle(command, running),
            Err(error) => log::warn!("A command could not be read: {error}"),
        }
    }
    drop(running);
    // The stdin reader holds a thread that only another line would end.
    std::process::exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn waits_longer_after_each_failure_and_starts_over_after_a_good_connection() {
        let brief = Duration::from_secs(1);
        assert_eq!(
            next_retry(Duration::from_secs(1), brief),
            Duration::from_secs(2)
        );
        assert_eq!(next_retry(Duration::from_secs(8), brief), LONGEST_RETRY);
        assert_eq!(next_retry(LONGEST_RETRY, brief), LONGEST_RETRY);
        assert_eq!(next_retry(LONGEST_RETRY, SETTLED_AFTER), FIRST_RETRY);
    }
}
