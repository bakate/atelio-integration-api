import { createApp } from "vue";
import App from "./App.vue";
import "./design/tokens.css";
import { i18n } from "./i18n.ts";

document.title = i18n.global.t("app.title");
createApp(App).use(i18n).mount("#app");
