<template>
  <div v-if="history" class="history-tools" role="group" aria-label="编辑历史">
    <button v-for="(label,index) in [history.undoLabel.value, history.redoLabel.value]" :key="index"
      type="button" :disabled="!label" :aria-label="index?'重做':'撤销'"
      :title="(index?'重做':'撤销')+label+(index?' (Ctrl+Shift+Z)':' (Ctrl+Z)')"
      @pointerdown="startPress($event,label,index)" @pointerup="endPress" @pointercancel="cancelPress"
      @pointerleave="endPress" @contextmenu.prevent @click="activate($event,index)">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"
        :style="{transform:index?'scaleX(-1)':undefined}"><path d="M8 3 3 8l5 5M4 8h8a5 5 0 0 1 0 10H9"/></svg>
      <span>{{index?'重做':'撤销'}}</span>
    </button>
    <Teleport to="body"><div v-if="notice" class="history-notice" role="status">{{ notice }}</div></Teleport>
  </div>
</template>
<script setup lang="ts">
import { inject, onBeforeUnmount, ref, watch } from 'vue';
import { historyKey } from '../../story/edit-history';
import type { StoryArchive } from '../../story/types';
const props=defineProps<{ archive: StoryArchive }>();
const history=inject(historyKey,null);
const notice=ref('');
let hold=0,hide=0,preview=false;
function display(text:string){
  notice.value=text;
  clearTimeout(hide);
  hide=window.setTimeout(()=>notice.value='',1700)
}
function endPress(){clearTimeout(hold)}
function cancelPress(){endPress();preview=false}
function startPress(event:PointerEvent,label:string,index:number){
  cancelPress();
  if(event.pointerType==='mouse'||!label)return;
  hold=window.setTimeout(()=>{
    preview=true;
    display((index?'重做':'撤销')+' · '+label+'，轻触执行')
  },450)
}
function activate(event:MouseEvent,index:number){
  endPress();
  if(preview&&event.detail!==0){preview=false;return}
  history?.move(props.archive,!!index)
}
watch(()=>history?.restored.value,()=>{if(history)display(history.feedback.value)});
onBeforeUnmount(()=>{endPress();clearTimeout(hide)})
</script>
