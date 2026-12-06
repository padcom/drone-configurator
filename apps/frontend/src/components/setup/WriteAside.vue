<template>
  <Pane tag="aside" :aria-label="t('setup.aside')">
    <!-- At the top, what stops a write (only when something does). -->
    <template v-if="write.reason.value" #top>
      <Banner :id="`${idPrefix}-blocked`" tone="warn">{{ write.reason.value }}</Banner>
    </template>
    <slot />
    <p :id="`${idPrefix}-status`" class="setup-status" role="status">{{ write.status.value }}</p>
    <!-- A write that stopped says which parameters were read back, which were not confirmed, and which were not written. -->
    <ul v-if="write.outcome.value.length > 0" :id="`${idPrefix}-outcome`" class="setup-outcome">
      <li v-for="line in write.outcome.value" :key="line">{{ line }}</li>
    </ul>
    <!-- At the bottom, fixed: what the page writes, and its buttons. -->
    <template #bottom>
      <slot name="bottom" />
    </template>
  </Pane>
</template>

<script setup lang="ts">
// The side of a page that writes parameters (Setup's PanelAside, a part of the Tune screen), a pane (components/ui/Pane.vue):
// at the TOP why nothing can be written now when it is the app's own (what the vehicle's state stops is said when Write is
// pressed, in a toast: usePanelWrite); in the body what the page adds and how the last write went in words; at the fixed BOTTOM
// what the page puts there (what it writes, and the buttons).
import { useI18n } from 'vue-i18n'
import Banner from '@/components/ui/Banner.vue'
import Pane from '@/components/ui/Pane.vue'
import type { PanelWrite } from '@/composables/usePanelWrite'

defineProps<{
  /** What the page says about writing. */
  write: PanelWrite
  /** A prefix for the ids of the parts, so that a page's own checks can find them. */
  idPrefix: string
}>()

const { t } = useI18n()
</script>
