import { createApp } from "vue";
import App from "./App.vue";
import "./design/tokens.css";
import { reportErrors } from "./error-reports.ts";
import { i18n } from "./i18n.ts";

document.title = i18n.global.t("app.title");
const app = createApp(App).use(i18n);
await reportErrors(app);
app.mount("#app");
