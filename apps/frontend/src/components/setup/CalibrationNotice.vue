<template>
  <!-- Nothing at all when there is nothing to say: no empty box, and no gap of the column for one. -->
  <Banner v-if="errorText" id="calibration-error" tone="error" urgent>{{ errorText }}</Banner>
</template>

<script setup lang="ts">
// What every calibration page says besides its own controls: what a refused call said. Why none can start now (no vehicle,
// armed, not known to be disarmed) is said when one is asked for, in an error toast (useCalibrationRefusal), and keeps no room in
// the page. How a calibration ended is a toast (useCalibrationToasts), and the vehicle's own texts during it are in the side
// panel (CalibrationSays).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Banner from '@/components/ui/Banner.vue'
import { useConfigurator } from '@/composables/useConfigurator'

const { t, te } = useI18n()
const { calibration } = useConfigurator()
const errorText = computed(() => {
  const code = calibration.errorCode.value
  if (code === null) {
    return ''
  }

  return te(`setup.calibration.error.${code}`) ? t(`setup.calibration.error.${code}`) : calibration.errorMessage.value ?? code
})
</script>
