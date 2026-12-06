<template>
  <section class="setup-page-body" :aria-labelledby="`${uid}-title`">
    <div class="setup-main">
      <h3 :id="`${uid}-title`" class="visually-hidden">{{ t('setup.section.devices') }}</h3>
      <p class="muted">{{ t('setup.devices.summary') }}</p>
      <div class="setup-devices">
        <ul class="setup-device-list" :aria-label="t('setup.devices.list')">
          <li v-for="device in rows" :key="device.id">
            <button
              type="button"
              class="setup-device"
              :class="[device.state, { selected: device.id === selected }]"
              :data-device="device.id"
              :aria-current="device.id === selected ? 'true' : undefined"
              @click="selected = device.id"
            >
              <span class="setup-device-dot" aria-hidden="true" />
              <span class="setup-device-name">{{ t(`setup.devices.device.${device.id}.name`) }}</span>
              <span class="setup-device-status">{{ device.status }}</span>
            </button>
          </li>
        </ul>
        <section id="setup-device-detail" class="setup-device-detail" :aria-labelledby="`${uid}-device`">
          <h4 :id="`${uid}-device`" class="setup-device-title">{{ t(`setup.devices.device.${selected}.name`) }}</h4>
          <p class="muted">{{ t(`setup.devices.device.${selected}.about`) }}</p>
          <template v-if="selected === 'gps'">
            <DeviceGps v-if="gpsOn" :panel="panel" :names="names" />
            <div v-else id="setup-device-off" class="setup-device-off">
              <p>{{ t('setup.devices.offHelp') }}</p>
              <RouterLink :to="{ name: sectionRouteName('setup', 'serial') }">{{ t('setup.devices.serialLink') }}</RouterLink>
            </div>
            <div class="setup-actions">
              <Button v-if="gpsOn" id="setup-device-toggle" @click="turnGpsOff">{{ t('setup.devices.turnOff') }}</Button>
              <Button v-else id="setup-device-toggle" variant="primary" @click="turnGpsOn">
                {{ t('setup.devices.turnOn') }}
              </Button>
            </div>
          </template>
          <template v-else>
            <p id="setup-device-elsewhere">{{ t('setup.devices.elsewhere', { params: paramsOf(selected) }) }}</p>
            <RouterLink to="/parameters">{{ t('setup.devices.openParameters') }}</RouterLink>
          </template>
        </section>
      </div>
    </div>
    <PanelAside :panel="panel" id-prefix="setup-devices" only-changed />
  </section>
</template>

<script setup lang="ts">
// Devices (the board SetupDevices): what is attached to the vehicle besides its own sensors, each with whether it is set up, and
// the one chosen in detail. The GPS (#106) is set up here: each unit's live state, where it is connected, its type and antenna
// position, how two are used, and whether the autopilot configures them (DeviceGps), and it is turned on (the first unit found by
// itself, AUTO) or off (both units None) here. The other devices say whether they are set up and where their settings are until
// their own issues bring them here. What is chosen is written through the side panel: one question, each read back, refused while
// the vehicle is armed or may be. The ids of the vehicle's own sensors are on the Vehicle information page.
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import DeviceGps from '@/components/setup/DeviceGps.vue'
import PanelAside from '@/components/setup/PanelAside.vue'
import Button from '@/components/ui/Button.vue'
import { useConfigurator } from '@/composables/useConfigurator'
import { useParamPanel } from '@/composables/useParamPanel'
import {
  DEVICES,
  type DeviceId,
  type DeviceState,
  deviceState,
  gpsParams,
  gpsWrites,
} from '@/lib/setup/devices'
import { fixKey, freshOf } from '@/lib/fly/telemetryCards'
import { sectionRouteName } from '@/screens/registry'

const { t } = useI18n()
const uid = useId()
const handle = useConfigurator()
/** Both firmwares' names: the panel writes the ones the vehicle has (the others are missing, and never shown). */
const ALL_GPS = [...new Set([...gpsWrites(gpsParams(() => false)), ...gpsWrites(gpsParams(id => id === 'GPS_TYPE'))])]
const panel = useParamPanel(ALL_GPS, handle)
const has = (id: string): boolean => handle.parameters.params.value.some(param => param.id === id)
const names = computed(() => gpsParams(has))
const selected = ref<DeviceId>('gps')

/**
 * What the vehicle has for a parameter (the GPS's as chosen on the page).
 *
 * @param id the parameter
 * @returns the value, or undefined when the vehicle has no such parameter
 */
function valueOf(id: string): number | undefined {
  return panel.value(id) ?? undefined
}

const gpsOn = computed(() => names.value.units.some(unit => (panel.value(unit.type) ?? 0) !== 0))

/**
 * What the list says of the GPS that is set up: the first unit's fix and satellites, or that nothing came from it yet.
 *
 * @returns the words
 */
function gpsStatus(): string {
  const gps = freshOf(handle.vehicle.telemetry.value?.gps)
  if (gps === undefined) {
    return t('setup.devices.gps.noData')
  }
  const fix = t(fixKey(gps.fixType))

  return gps.satellites === undefined ? fix : t('setup.devices.live', { fix, count: gps.satellites })
}

/**
 * Whether a device is set up: the GPS as chosen on the page (a unit turned on or off here shows so before it is written).
 *
 * @param device the device
 * @returns its state
 */
function stateOf(device: (typeof DEVICES)[number]): DeviceState {
  return device.id === 'gps' && gpsOn.value ? 'on' : deviceState(device, valueOf)
}

const rows = computed(() => DEVICES.map(device => {
  const state = stateOf(device)
  const live = device.id === 'gps' && state === 'on'

  return { id: device.id, state, status: live ? gpsStatus() : t(`setup.devices.state.${state}`) }
}))

/**
 * The parameters of a device, for the words that say where its settings are.
 *
 * @param id the device
 * @returns their names
 */
function paramsOf(id: DeviceId): string {
  const device = DEVICES.find(one => one.id === id)

  return (device?.params ?? []).filter(has).join(', ')
}

/** Turns the GPS on: the first unit finds its receiver by itself (AUTO). Chosen here, written from the side panel. */
function turnGpsOn(): void {
  panel.set(names.value.units[0].type, 1)
}

/** Turns the GPS off: both units None. Chosen here, written from the side panel. */
function turnGpsOff(): void {
  for (const unit of names.value.units) {
    if (has(unit.type)) {
      panel.set(unit.type, 0)
    }
  }
}
</script>
