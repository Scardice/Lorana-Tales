import { ref, type InjectionKey } from 'vue';
import { isEqual } from 'lodash-es';
import type { StoryArchive, StorySettings } from './types';

type Step = { archive: StoryArchive; label: string };
export const historyKey: InjectionKey<ReturnType<typeof createEditHistory>> = Symbol('story history');

// editStoryArchive shares unchanged records and media. Keep proxies out of the history.
export function createEditHistory(apply: (value: StoryArchive) => void, beforeRestore?:()=>void) {
  const past: Step[] = [], future: Step[] = [];
  const undoLabel = ref(''), redoLabel = ref(''), restored = ref(0), anchor = ref('');
  const feedback = ref('');
  let lastGroup = '', lastTime = 0;
  function sync() {
    undoLabel.value = past.at(-1)?.label || '';
    redoLabel.value = future.at(-1)?.label || '';
  }
  function reset() {
    past.length = future.length = 0;
    feedback.value='';anchor.value='';
    lastGroup = '';
    sync();
  }
  function trim(current: StoryArchive, mediaChanged: boolean) {
    const seen = new Set(mediaChanged ? current.assets.values() : []);
    let bytes = 0, rows = 0;
    // Limit the number of retained array slots and extra media separately.
    for (let i = past.length - 1; i >= 0; i--) {
      const item = past[i].archive;
      rows += item.document.messages.length;
      if(mediaChanged)for (const buffer of item.assets.values()) {
        if (!seen.has(buffer)) { seen.add(buffer); bytes += buffer.byteLength; }
      }
      if (past.length-i > 60 || (rows > 250000 && i < past.length-1) || bytes > 64*1024*1024) {
        past.splice(0, i+1);
        break;
      }
    }
  }
  function record(before: StoryArchive, after: StoryArchive, sourceEdit: boolean) {
    const a=before.document, b=after.document;
    const changes=b.messages.length-a.messages.length;
    const settingKeys=(Object.keys(b.settings) as (keyof StorySettings)[]).filter(k=>a.settings[k]!==b.settings[k]);
    const mediaChanged=before.assets.size!==after.assets.size ||
      Array.from(before.assets).some(([id,bytes])=>after.assets.get(id)!==bytes);
    // A map/filter that returns the original contents is not a new branch.
    // Compare shared arrays by identity first, then inspect only changed records.
    const content=changes!==0||a.title!==b.title||a.author!==b.author||mediaChanged||
      !isEqual(a.source,b.source)||!isEqual(a.characters,b.characters)||
      !isEqual(a.effectTracks,b.effectTracks)||!isEqual(a.characterStateEvents,b.characterStateEvents)||
      (a.messages!==b.messages && a.messages.some((m,i)=>m!==b.messages[i]&&!isEqual(m,b.messages[i])));
    if(!content&&!settingKeys.length)return false;
    const label=sourceEdit?'源码修改':changes>0?'添加 '+changes+' 条消息':changes<0?'删除 '+(-changes)+' 条消息':
      a.title!==b.title?'修改标题':a.characters!==b.characters?'角色修改':a.effectTracks!==b.effectTracks?'区间编排':
      !content?'设置调整':'消息修改';
    const key=settingKeys[0];
    const group=!content&&settingKeys.length===1&&typeof b.settings[key]==='number'?key:'';
    const now=Date.now();
    if(!group||group!==lastGroup||now-lastTime>500)past.push({archive:before,label});
    lastTime=now;lastGroup=group;
    future.length=0;
    trim(after,mediaChanged);
    sync();
    return true;
  }
  function markRestored(label:string,redo:boolean) {
    feedback.value=(redo?'已重做 · ':'已撤销 · ')+label;
    sync();
  }
  function move(current: StoryArchive, redo=false) {
    const step=(redo?future:past).pop();
    if(!step)return;
    beforeRestore?.();
    (redo?past:future).push({archive:current,label:step.label});
    lastGroup='';
    markRestored(step.label,redo);
    const was=current.document.messages, next=step.archive.document.messages;
    anchor.value='';
    if(next.length&&next.length!==was.length){
      let index=0;
      while(index<next.length&&index<was.length&&next[index].id===was[index].id)index++;
      anchor.value=next[Math.min(index,next.length-1)].id
    }
    apply({...step.archive,document:{...step.archive.document,updatedAt:new Date().toISOString()}});
    restored.value++;
  }
  return { record, move, reset, undoLabel, redoLabel, restored, anchor, feedback };
}
