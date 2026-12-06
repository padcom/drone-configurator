<template>
  <section class="tune-page" :aria-labelledby="`${uid}-title`">
    <PageSplit class="tune-split">
      <!-- The main column: what is tuned scrolls; "Put back initial values" is fixed below it, in view. -->
      <Pane tag="div" class="tune-main">
        <div class="setup-main">
          <h3 :id="`${uid}-title`" class="visually-hidden">{{ title }}</h3>
          <slot />
        </div>
        <template #bottom>
          <div class="tune-main-bottom">
            <Button
              :id="`${idPrefix}-initial`"
              :disabled="!tune.movable.value || tune.panel.writing.value"
              @click="tune.backToInitial()"
            >
              {{ t('tune.backToInitial') }}
            </Button>
          </div>
        </template>
      </Pane>
      <!-- The aside: why nothing can be written at the top, how the last write went in the body, and what it writes (the changed
           values, as the Parameters page lists them) with the Write button fixed at the bottom. -->
      <WriteAside class="tune-aside" :write="write" :id-prefix="idPrefix">
        <template #bottom>
          <TuneWrites
            :panel="tune.panel"
            :id-prefix="idPrefix"
            :hold="tune.overLimit.value"
            :over-limit-ids="tune.overLimitIds.value"
          />
        </template>
      </WriteAside>
    </PageSplit>
  </section>
</template>

<script setup lang="ts">
// The layout of a part of the Tune screen (the rate loop, the other groups, the filters), from the page layout of
// components/ui/Pane.vue: the main column scrolls with "Put back initial values" fixed under it, and the aside has what blocks a
// write at its top, how the last write went in its body, and what it writes, with the Write button, fixed at its bottom. The
// part gives its own content (the default slot) and its heading (the section's name for a screen reader).
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import WriteAside from '@/components/setup/WriteAside.vue'
import TuneWrites from '@/components/tune/TuneWrites.vue'
import Button from '@/components/ui/Button.vue'
import PageSplit from '@/components/ui/PageSplit.vue'
import Pane from '@/components/ui/Pane.vue'
import { usePanelWrite } from '@/composables/usePanelWrite'
import type { TunePanel } from '@/composables/useTunePanel'

const props = defineProps<{
  /** The part's tuning panel (what its page got from `useTunePanel`). */
  tune: TunePanel
  /** The section's name: a heading for a screen reader only (the tabs say where the page is). */
  title: string
  /** A prefix for the ids of the parts (`tune-rate`), so that a page's own checks can find them. */
  idPrefix: string
}>()

const { t } = useI18n()
const uid = useId()
const write = usePanelWrite(() => props.tune.panel, () => props.tune.overLimit.value)
</script>
