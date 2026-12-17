import esphome.codegen as cg
import esphome.config_validation as cv
from esphome.components import display, runtime_image, text_sensor
from esphome.const import CONF_HEIGHT, CONF_ID, CONF_WIDTH

DEPENDENCIES = ["display"]
AUTO_LOAD = ["runtime_image", "text_sensor"]
ns = cg.esphome_ns.namespace("castkit_display")
CastKitDisplay = ns.class_("CastKitDisplay", cg.Component)
CONFIG_SCHEMA = cv.Schema(
    {
        cv.GenerateID(): cv.declare_id(CastKitDisplay),
        cv.Required("display_id"): cv.use_id(display.Display),
        cv.Required("events_id"): cv.use_id(text_sensor.TextSensor),
        # The frame size the renderer sends, in the display's rotated
        # coordinates. The defaults are the WT32-SC01 Plus in landscape.
        cv.Optional(CONF_WIDTH, default=480): cv.int_range(min=1, max=1024),
        cv.Optional(CONF_HEIGHT, default=320): cv.int_range(min=1, max=1024),
    }
).extend(cv.COMPONENT_SCHEMA)


async def to_code(config):
    var = cg.new_Pvariable(config[CONF_ID])
    await cg.register_component(var, config)
    cg.add(var.set_display(await cg.get_variable(config["display_id"])))
    cg.add(var.set_events(await cg.get_variable(config["events_id"])))
    cg.add(var.set_size(config[CONF_WIDTH], config[CONF_HEIGHT]))
    runtime_image.enable_format("JPEG")
    runtime_image.enable_format("PNG")
