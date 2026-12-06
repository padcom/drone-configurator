<template>
  <fieldset class="tune-row tune-bits" :data-tune="param.id" :data-status="status" :disabled="off">
    <legend class="tune-head">
      <span class="tune-label">{{ label }}</span>
      <code class="tune-names">{{ param.id }}</code>
    </legend>
    <Checkbox
      v-for="option in bits"
      :key="option.bit"
      :model-value="isSet(value, option.bit, type)"
      :aria-describedby="`${uid}-note ${uid}-status`"
      @update:model-value="(on: boolean) => toggle(option.bit, on)"
    >
      {{ option.name }}
    </Checkbox>
    <FieldStatusLine
      :name="label"
      :facts="panel.facts(param.id)"
      :show="showNumber"
      :rejection="panel.rejection(param.id)"
      :status-id="`${uid}-status`"
      @keep="panel.keep(param.id)"
      @take="panel.take(param.id)"
    />
    <p v-if="help" class="muted tune-help">{{ help }}</p>
    <p class="muted tune-was">{{ was }}</p>
    <p :id="`${uid}-note`" class="tune-note" :class="{ problem: locked }" role="status">{{ note }}</p>
  </fieldset>
</template>

<script setup lang="ts">
// One mask of named bits of the Tune screen (the notch's harmonics and options): the parameter's name, a box for each bit with
// ArduPilot's name of it, "was X" from the initial values of the session. Read only when the vehicle starts, so, like a named
// choice, it is off while the vehicle is armed, and says so. The boxes stay Tune's own (the board shows each bit); under them,
// what a bound field says of its parameter (components/fields/FieldStatusLine.vue): the vehicle's value, a draft, a write under
// way, verified or rejected, and a conflict with the choice to keep the draft or take the vehicle's value.
import { computed, useId } from 'vue'
import FieldStatusLine from '@/components/fields/FieldStatusLine.vue'
import { useConfigurator } from '@/composables/useConfigurator'
import { useTuneRow } from '@/composables/useTuneRow'
import type { ParamPanel } from '@/composables/useParamPanel'
import { statusOf } from '@/lib/params/fieldState'
import { showNumber } from '@/lib/params/paramValue'
import { type BitOption, isSet, withBit } from '@/lib/params/bitmask'
import type { TuneParam } from '@/lib/tune/table'
import Checkbox from '@/components/ui/Checkbox.vue'

const props = defineProps<{
  /** What the row is, in words. */
  label: string
  /** The table's entry. */
  param: TuneParam
  /** The named bits, the lowest first. */
  bits: BitOption[]
  /** The page's parameters. */
  panel: ParamPanel
  /** A line that says what to know before changing it, if there is one. */
  help?: string
}>()

const uid = useId()
const handle = useConfigurator()
const value = computed(() => props.panel.value(props.param.id) ?? 0)
/** The parameter's MAVLink type: its bits are read and set as that type holds them (a negative INT16 too). */
const type = computed(() => handle.parameters.byId.value.get(props.param.id)?.type ?? 'INT32')
const status = computed(() => statusOf(props.panel.facts(props.param.id)))
const { locked, off, was, note } = useTuneRow(props)

/**
 * A box was ticked or cleared.
 *
 * @param bit the bit
 * @param on whether it is ticked now
 */
function toggle(bit: number, on: boolean): void {
  props.panel.set(props.param.id, withBit(value.value, bit, on, type.value))
}
</script>
