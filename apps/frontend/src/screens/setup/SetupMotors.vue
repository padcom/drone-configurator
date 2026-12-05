<template>
  <section class="setup-page-body single" :aria-labelledby="`${uid}-title`">
    <div class="setup-main">
      <h3 :id="`${uid}-title`" class="visually-hidden">{{ t('setup.section.motors') }}</h3>
      <p class="muted">{{ t('setup.motors.summary') }}</p>
      <SetupMotorTest />
    </div>
  </section>
</template>

<script setup lang="ts">
// The motors: the test of each motor (the section SetupMotorTest, held buttons, locked until it is unlocked), across the whole
// column, so that the warning about the propellers reads in a line or two. The page writes no parameter: the ESC protocol and the
// spin thresholds are on the ESCs' page.
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import SetupMotorTest from './SetupMotorTest.vue'

const { t } = useI18n()
const uid = useId()
</script>
