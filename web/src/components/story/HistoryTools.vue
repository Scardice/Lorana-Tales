<template>
  <div v-if="history" class="history-tools" role="group" aria-label="编辑历史">
    <button v-for="(label,index) in [history.undoLabel.value, history.redoLabel.value]" :key="index"
      type="button" :disabled="!label" :aria-label="index?'重做':'撤销'"
      :title="(index?'重做':'撤销')+label+(index?' (Ctrl+Shift+Z)':' (Ctrl+Z)')"
      @click="history.move(archive,!!index)">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"
        :style="{transform:index?'scaleX(-1)':undefined}"><path d="M8 3 3 8l5 5M4 8h8a5 5 0 0 1 0 10H9"/></svg>
    </button>
  </div>
</template>
<script setup lang="ts">
import { inject } from 'vue';
import { historyKey } from '../../story/edit-history';
import type { StoryArchive } from '../../story/types';
defineProps<{ archive: StoryArchive }>();
const history=inject(historyKey,null);
</script>
