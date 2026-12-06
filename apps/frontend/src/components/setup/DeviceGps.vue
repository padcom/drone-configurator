<template>
  <div class="setup-device-gps">
    <section
      v-for="unit in units"
      :key="unit.n"
      class="setup-gps-unit"
      :data-gps="unit.n"
      :aria-labelledby="`${uid}-gps${unit.n}`"
    >
      <h5 :id="`${uid}-gps${unit.n}`" class="kit-section-label setup-label">{{ t('setup.devices.gps.unit', { n: unit.n }) }}</h5>
      <div v-if="unit.on" class="setup-gps-live">
        <StatCell :label="t('setup.devices.gps.fix')">{{ unit.fix }}</StatCell>
        <StatCell :label="t('setup.devices.gps.satellites')">{{ unit.satellites }}</StatCell>
        <StatCell :label="t('setup.devices.gps.hdop')">{{ unit.hdop }}</StatCell>
        <StatCell :label="t('setup.devices.gps.accuracy')">{{ unit.accuracy }}</StatCell>
        <StatCell :label="t('setup.devices.gps.where')"><span class="setup-gps-where">{{ unit.where }}</span></StatCell>
      </div>
      <div class="setup-fields">
        <label :for="`${uid}-type${unit.n}`">{{ t('setup.devices.gps.type') }}</label>
        <PanelField
          :panel="panel"
          :id="unit.params.type"
          kind="enum"
          :input-id="`${uid}-type${unit.n}`"
          :options="types"
          :label="t('setup.devices.gps.typeOf', { n: unit.n })"
        />
      </div>
      <div v-if="unit.on" class="setup-gps-position" role="group" :aria-label="t('setup.devices.gps.positionOf', { n: unit.n })">
        <p class="muted">{{ t('setup.devices.gps.positionHelp') }}</p>
        <div class="setup-gps-axes">
          <div v-for="axis in AXES" :key="axis" class="setup-fields">
            <label :for="`${uid}-${axis}${unit.n}`">{{ t(`setup.devices.gps.${axis}`) }}</label>
            <PanelField
              :panel="panel"
              :id="unit.params[axis]"
              :input-id="`${uid}-${axis}${unit.n}`"
              unit="m"
              :min="-5"
              :max="5"
              :step="0.01"
              :label="t('setup.devices.gps.axisOf', { axis: t(`setup.devices.gps.${axis}`), n: unit.n })"
            />
          </div>
        </div>
      </div>
    </section>
    <section v-if="units[1]?.on" class="setup-gps-two" :aria-labelledby="`${uid}-two`">
      <h5 :id="`${uid}-two`" class="kit-section-label setup-label">{{ t('setup.devices.gps.two') }}</h5>
      <div class="setup-fields">
        <label :for="`${uid}-switch`">{{ t('setup.devices.gps.autoSwitch') }}</label>
        <PanelField :panel="panel" :id="names.autoSwitch" kind="enum" :input-id="`${uid}-switch`" :options="autoSwitch" />
      </div>
      <div class="setup-fields">
        <label :for="`${uid}-primary`">{{ t('setup.devices.gps.primary') }}</label>
        <PanelField :panel="panel" :id="names.primary" kind="enum" :input-id="`${uid}-primary`" :options="primary" />
      </div>
    </section>
    <div class="setup-fields">
      <label :for="`${uid}-config`">{{ t('setup.devices.gps.autoConfig') }}</label>
      <PanelField :panel="panel" :id="names.autoConfig" kind="enum" :input-id="`${uid}-config`" :options="autoConfig" />
    </div>
    <p class="muted">{{ t('setup.devices.gps.reboot') }}</p>
  </div>
</template>

<script setup lang="ts">
// The GPS of Setup › Devices (#106): for each of the two units, how it is doing now (the fix, the satellites, the HDOP and the
// horizontal accuracy, from GPS_RAW_INT and GPS2_RAW; nothing once they are old) and where it is connected (a DroneCAN node, the
// serial port given to GPS, or a link of its own), its type, and where its antenna is; with two, which is used and which first;
// and whether the autopilot configures them. The names of the values are ArduPilot's (lib/setup/devices.ts). Everything is a
// field bound to its parameter, written through the page's panel (one question, each read back).
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import PanelField from '@/components/fields/PanelField.vue'
import StatCell from '@/components/ui/StatCell.vue'
import type { ParamPanel } from '@/composables/useParamPanel'
import { useConfigurator } from '@/composables/useConfigurator'
import type { GpsGroup } from '@/generated/app'
import { useFormat } from '@/i18n/useFormat'
import {
  GPS_AUTO_CONFIG,
  GPS_AUTO_SWITCH,
  GPS_PRIMARY,
  GPS_TYPES,
  type GpsParams,
  type GpsWhere,
  gpsWhere,
} from '@/lib/setup/devices'
import { fixKey, freshOf } from '@/lib/fly/telemetryCards'
import { optionsOf } from '@/lib/setup/frame'
import { portParams, MAX_PORTS } from '@/lib/setup/serial'

const props = defineProps<{
  /** The page's parameters. */
  panel: ParamPanel
  /** The GPS parameters under the names the vehicle has. */
  names: GpsParams
}>()

const AXES = ['x', 'y', 'z'] as const

const { t } = useI18n()
const uid = useId()
const { number } = useFormat()
const handle = useConfigurator()
const types = optionsOf(GPS_TYPES)
const autoSwitch = optionsOf(GPS_AUTO_SWITCH)
const primary = optionsOf(GPS_PRIMARY)
const autoConfig = optionsOf(GPS_AUTO_CONFIG)

/** The SERIALn_PROTOCOL of each port the vehicle has. */
const protocols = computed(() => {
  const out = new Map<number, number>()
  for (let port = 0; port < MAX_PORTS; port++) {
    const value = props.panel.vehicleValue(portParams(port).protocol)
    if (value !== null) {
      out.set(port, value)
    }
  }

  return out
})

/**
 * The serial port a unit is on, in words.
 *
 * @param port the port, or null when no port is set to GPS for it
 * @returns the words
 */
function serialText(port: number | null): string {
  return port === null ? t('setup.devices.gps.at.noSerial') : t('setup.devices.gps.at.serial', { port })
}

/**
 * Where a unit is, in words.
 *
 * @param where where it is
 * @returns the words
 */
function whereText(where: GpsWhere): string {
  if (where.kind === 'dronecan') {
    const { node } = where

    return node === null ? t('setup.devices.gps.at.dronecanWaiting') : t('setup.devices.gps.at.dronecan', { node })
  }

  return where.kind === 'serial' ? serialText(where.port) : t(`setup.devices.gps.at.${where.kind}`)
}

/**
 * A unit's report, unless it is old.
 *
 * @param unit 0 or 1
 * @returns the group, or undefined
 */
function liveOf(unit: number): GpsGroup | undefined {
  const now = handle.vehicle.telemetry.value
  if (!now) {
    return undefined
  }

  return freshOf(unit === 0 ? now.gps : now.gps2)
}

/**
 * A number of a report, or the dash for none.
 *
 * @param value the number
 * @param digits its decimals
 * @param key the message it goes in, if any
 * @returns the words
 */
function figure(value: number | undefined, digits: number, key?: string): string {
  if (value === undefined) {
    return '—'
  }
  const text = number(value, digits)

  return key === undefined ? text : t(key, { value: text })
}

/**
 * What a unit's cells say: its fix, satellites, HDOP and accuracy, or that nothing came from it.
 *
 * @param live its report, or undefined
 * @returns the words of each cell
 */
function cellsOf(live: GpsGroup | undefined): { fix: string, satellites: string, hdop: string, accuracy: string } {
  if (live === undefined) {
    return { fix: t('setup.devices.gps.noData'), satellites: '—', hdop: '—', accuracy: '—' }
  }

  return {
    fix: t(fixKey(live.fixType)),
    satellites: figure(live.satellites, 0),
    hdop: figure(live.hdop, 1),
    // (two decimals under a metre: an RTK fix is good to a few centimetres)
    accuracy: figure(live.accuracy, (live.accuracy ?? 1) < 1 ? 2 : 1, 'setup.devices.gps.metres'),
  }
}

const units = computed(() => props.names.units.map((params, unit) => {
  const type = props.panel.value(params.type) ?? 0
  const node = props.panel.vehicleValue(params.node) ?? undefined

  return {
    n: unit + 1,
    params,
    on: type !== 0,
    ...cellsOf(liveOf(unit)),
    where: whereText(gpsWhere(unit, type, node, protocols.value)),
  }
}))
</script>
