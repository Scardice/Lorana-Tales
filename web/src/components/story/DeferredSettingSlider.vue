<template>
	<label class="deferred-setting-slider">
		<span>{{ label }}</span>
		<n-slider
			v-model:value="localValue"
			:min="min"
			:max="max"
			:step="step"
			@dragstart="beginDrag"
			@dragend="finishDrag"
			@update:value="previewValue"
		/>
		<span>{{ localValue }}{{ unit }}</span>
	</label>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";

const props = withDefaults(defineProps<{
	label: string;
	value: number;
	min: number;
	max: number;
	step?: number;
	unit?: string;
}>(), { step: 1, unit: "" });

const emit = defineEmits<{
	preview: [value: number];
	commit: [value: number];
}>();

const localValue = ref(props.value);
let dragging = false;
let previewFrame = 0;

function clampedValue(value: number) {
	return Math.min(props.max, Math.max(props.min, value));
}

watch(() => [props.value, props.min, props.max] as const, ([value]) => {
	if (!dragging) localValue.value = clampedValue(value);
}, { immediate: true });

function flushPreview() {
	if (previewFrame) cancelAnimationFrame(previewFrame);
	previewFrame = 0;
	emit("preview", localValue.value);
}

function previewValue() {
	// Keyboard changes have no dragend. Commit before a close or mode switch can unmount us.
	if (!dragging) {
		flushPreview();
		emit("commit", localValue.value);
		return;
	}
	if (!previewFrame) {
		previewFrame = requestAnimationFrame(() => {
			previewFrame = 0;
			emit("preview", localValue.value);
		});
	}
}

function beginDrag() {
	dragging = true;
}

function finishDrag() {
	dragging = false;
	flushPreview();
	emit("commit", localValue.value);
}

onBeforeUnmount(() => {
	if (previewFrame) cancelAnimationFrame(previewFrame);
});
</script>
