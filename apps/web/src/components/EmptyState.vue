<script setup lang="ts">
import type { Component } from 'vue';

withDefaults(
  defineProps<{
    title: string;
    desc?: string;
    icon?: Component;
  }>(),
  { desc: '', icon: undefined },
);
</script>

<template>
  <div class="empty-state">
    <div class="empty-icon">
      <el-icon v-if="icon" :size="26"><component :is="icon" /></el-icon>
    </div>
    <h4>{{ title }}</h4>
    <p v-if="desc">{{ desc }}</p>
    <slot />
  </div>
</template>
