import {
  AdaptiveGrid,
  Badge,
  Button,
  Card,
} from "@charcuterie/ui"
import {
  CheckCircle2,
  CircleOff,
  Power,
  Trash2,
} from "lucide-react"
import { useState } from "react"
import { PluginInstaller } from "./PluginInstaller.tsx"
import { mutate, type Platform } from "./platformApi.ts"
export const Plugins = ({
  platform,
  onRefresh,
}: {
  platform: Platform
  onRefresh: () => Promise<void>
}) => {
  const [busyId, setBusyId] = useState<string | null>(null)
  const [message, setMessage] = useState("")
  const [isError, setIsError] = useState(false)
  const setPluginEnabled = async (
    id: string,
    isEnabled: boolean,
  ) => {
    setBusyId(id)
    setMessage("")
    setIsError(false)
    try {
      await mutate(
        `/api/manage/platform/plugins/${encodeURIComponent(id)}`,
        { isEnabled },
        "PUT",
      )
      await onRefresh()
      setMessage(
        isEnabled
          ? "Plugin enabled. Its components are available in the library."
          : "Plugin disabled.",
      )
    } catch (error) {
      setIsError(true)
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not update the plugin.",
      )
    } finally {
      setBusyId(null)
    }
  }
  const removePlugin = async (id: string) => {
    setBusyId(id)
    setMessage("")
    setIsError(false)
    try {
      await mutate(
        `/api/manage/platform/plugin-packages/${encodeURIComponent(id)}`,
        {},
        "DELETE",
      )
      await onRefresh()
      setMessage("Plugin removed.")
    } catch (error) {
      setIsError(true)
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not remove the plugin.",
      )
    } finally {
      setBusyId(null)
    }
  }
  return (
    <div className="grid min-w-0 gap-4">
      <PluginInstaller
        isAvailable={
          platform.isPluginInstallationAvailable !== false
        }
        onRefresh={onRefresh}
      />
      {platform.pluginErrors?.map((error) => (
        <p role="alert" key={error.name}>
          {error.name}: {error.error}
        </p>
      ))}
      {platform.pluginPackages
        ?.filter(
          (item) =>
            !platform.plugins.some(
              (plugin) => plugin.id === item.pluginId,
            ),
        )
        .map((item) => (
          <Card key={item.pluginId} heading={item.name}>
            <p>
              The package could not load. Install a
              compatible version or remove its saved
              configuration before removing it.
            </p>
            <Button
              appearance="outline"
              iconStart={
                <Trash2
                  aria-hidden="true"
                  size={16}
                  strokeWidth={2}
                />
              }
              isDisabled={busyId !== null}
              onClick={() =>
                void removePlugin(item.pluginId)
              }
            >
              Remove {item.name}
            </Button>
          </Card>
        ))}
      {message ? (
        <p
          role={isError ? "alert" : "status"}
          className={
            isError
              ? "text-intent-danger-content"
              : "text-content-secondary"
          }
        >
          {message}
        </p>
      ) : null}
      <AdaptiveGrid
        itemBlockSize={208}
        chromeBlockSize={224}
        maxColumns={6}
        minColumnInlineSize={320}
      >
        {platform.plugins.map((plugin) => (
          <Card key={plugin.id} heading={plugin.name}>
            <p className="text-content-secondary">
              Version {plugin.version}
            </p>
            <div className="mt-2">
              <Badge
                appearance="outline"
                icon={
                  plugin.isEnabled === false ? (
                    <CircleOff
                      aria-hidden="true"
                      size={12}
                      strokeWidth={2}
                    />
                  ) : (
                    <CheckCircle2
                      aria-hidden="true"
                      size={12}
                      strokeWidth={2}
                    />
                  )
                }
                intent={
                  plugin.isEnabled === false
                    ? "neutral"
                    : "success"
                }
                size="sm"
              >
                {plugin.isEnabled === false
                  ? "Disabled"
                  : "Enabled"}
              </Badge>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                appearance="outline"
                iconStart={
                  <Power
                    aria-hidden="true"
                    size={16}
                    strokeWidth={2}
                  />
                }
                isLoading={busyId === plugin.id}
                isDisabled={
                  busyId !== null && busyId !== plugin.id
                }
                onClick={() =>
                  void setPluginEnabled(
                    plugin.id,
                    plugin.isEnabled === false,
                  )
                }
              >
                {plugin.isEnabled === false
                  ? `Enable ${plugin.name}`
                  : `Disable ${plugin.name}`}
              </Button>
              {platform.pluginPackages?.some(
                (item) => item.pluginId === plugin.id,
              ) ? (
                <Button
                  appearance="outline"
                  iconStart={
                    <Trash2
                      aria-hidden="true"
                      size={16}
                      strokeWidth={2}
                    />
                  }
                  isDisabled={busyId !== null}
                  onClick={() =>
                    void removePlugin(plugin.id)
                  }
                >
                  Remove {plugin.name}
                </Button>
              ) : null}
            </div>
          </Card>
        ))}
      </AdaptiveGrid>
      <a
        className="underline"
        href="https://github.com/Sawtaytoes/castkit/blob/master/docs/plugins.md"
        target="_blank"
        rel="noreferrer"
      >
        Plugin authoring guide
      </a>
    </div>
  )
}
