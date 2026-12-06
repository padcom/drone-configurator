<template>
  <section class="tune" :aria-labelledby="`${uid}-title`">
    <h2 :id="`${uid}-title`" class="visually-hidden">{{ t('screen.tune') }}</h2>
    <!-- The disarming is announced once, politely (the arming is a toast, which a screen reader hears too). -->
    <p id="tune-armed-status" class="visually-hidden" role="status">{{ announcement }}</p>
    <SectionNav :label="t('tune.sections')" :sections="tabs" />
    <!-- Which part was chosen, said politely (a screen reader hears no change when only the part under the tabs is another). -->
    <p class="visually-hidden" role="status">{{ shown }}</p>
    <RouterView v-slot="{ Component, route }">
      <KeepAlive>
        <component :is="Component" :key="String(route.name)" />
      </KeepAlive>
    </RouterView>
  </section>
</template>

<script setup lang="ts">
// The Tune screen: the tabs of its parts (the registry's list), the part that the address names, and, when the vehicle ARMS while
// the screen is shown (or the screen is shown on an armed vehicle), a warning toast that changes apply in flight (the leader's
// decision Q7: tuning is the one place where a write goes to an armed vehicle, after a hold). On the Filters tab the toast says
// which settings can change while armed. Nothing keeps room for it in the page, so nothing moves when the vehicle arms (#562).
// A state that is not known is not said to be armed (the panels say so). The disarming is announced once, politely.
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import SectionNav from '@/components/ui/SectionNav.vue'
import { useToasts } from '@/composables/toasts'
import { useConfigurator } from '@/composables/useConfigurator'
import { armedNow } from '@/composables/useArmGrace'
import { SCREENS, sectionRouteName } from '@/screens/registry'

const { t } = useI18n()
const uid = useId()
const route = useRoute()
const handle = useConfigurator()
const SCREEN = 'tune'
const sections = SCREENS.find(screen => screen.id === SCREEN)?.sections ?? []
const tabs = computed(() => sections.map(section => ({
  id: section.id,
  to: { name: sectionRouteName(SCREEN, section.id) },
  label: t(section.titleKey),
})))

/**
 * Whether the vehicle was last known to be armed: a moment in which its state is not known (a late heartbeat) changes nothing,
 * so the arming is told once, not again after each such moment.
 */
const armed = ref(false)
watch(() => armedNow(handle.fields.telemetry.value), now => {
  if (now !== undefined) {
    armed.value = now
  }
}, { immediate: true })
/** Said when the vehicle disarms, and nothing before: empty until then (a change, not an insertion). */
const announcement = ref('')
watch(armed, now => {
  if (!now) {
    announcement.value = t('tune.disarmedAnnounce')
  }
})

// The live response runs while this screen is shown and a vehicle is connected: the backend asks the vehicle for the two
// messages when it starts, and gives the vehicle's message rates back when it ends (the screen is left, the link lost). Pages
// are kept alive, so leaving is a deactivation, not an unmount.
const shownNow = ref(false)
const connected = computed(() => handle.fields.connection.value.state === 'connected')
onMounted(() => void (shownNow.value = true))
onActivated(() => void (shownNow.value = true))
onDeactivated(() => void (shownNow.value = false))
onBeforeUnmount(() => {
  // (the watcher below is gone with the screen: the stream is ended here)
  shownNow.value = false
  handle.tuning.stop()
})

/** Tells, in a warning toast, that changes apply in flight; on the Filters tab, which settings can change while armed. */
function tellArmed(): void {
  const filters = route.name === sectionRouteName(SCREEN, 'filters')
  useToasts().push({ id: 'tune-armed', severity: 'warning', text: t(filters ? 'tune.filters.armed' : 'tune.armedAnnounce') })
}

// The toast: when the vehicle arms while the screen is shown, or the screen is shown on an armed vehicle.
watch(() => armed.value && shownNow.value, (armedAndShown, before) => {
  if (armedAndShown && !before) {
    tellArmed()
  }
})

watch([shownNow, connected], ([shown, up]) => {
  if (shown && up) {
    handle.tuning.start()
  } else {
    handle.tuning.stop()
  }
}, { immediate: true })

const titleKey = ref('')
watch(() => route.meta, meta => {
  if (meta.screen === SCREEN && typeof meta.titleKey === 'string') {
    titleKey.value = meta.titleKey
  }
}, { immediate: true })
const shown = computed(() => titleKey.value === '' ? '' : t('tune.shown', { section: t(titleKey.value) }))
</script>
