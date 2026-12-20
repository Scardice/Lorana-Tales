import { createApp } from "vue";
import App from "./App.vue";
import { installDialogInteractions } from "./ui/dialog-interactions";

import "~/styles/index.scss";
import "~/styles/studio.scss";
import "./str.polyfill.ts";
// import 'vue-virtual-scroller/dist/vue-virtual-scroller.css'

import { createPinia } from "pinia";

// import { RecycleScroller, DynamicScroller, DynamicScrollerItem } from 'vue-virtual-scroller'

const app = createApp(App);
app.use(createPinia());
// app.component('DynamicScroller', DynamicScroller);
// app.component('DynamicScrollerItem', DynamicScrollerItem);
// app.component('RecycleScroller', RecycleScroller);
// app.use(ElementPlus);
app.mount("#app");
const disposeDialogs = installDialogInteractions();
if (import.meta.hot) import.meta.hot.dispose(disposeDialogs);
