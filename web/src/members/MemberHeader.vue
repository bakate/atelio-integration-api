<script setup lang="ts">
import { onMounted, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import AppButton from "../design/AppButton.vue";
import type { Member } from "../entry-point/v2.ts";
import { useMemberDescription } from "./member-description.ts";

defineProps<{ member: Member }>();
const emit = defineEmits<{ change: [] }>();

const { t } = useI18n();
const describe = useMemberDescription();
const identity = useTemplateRef("identity");

const initialsOf = (name: string): string => {
  const words = name.trim().split(/\s+/);
  const firstAndLast = words.length > 1 ? [words[0], words.at(-1)] : words;
  return firstAndLast
    .map((word) => word?.charAt(0) ?? "")
    .join("")
    .toLocaleUpperCase();
};

// The member button just picked is gone: focus goes to whom the visitor now acts as.
onMounted(() => identity.value?.focus());
</script>

<template>
  <div class="member-header">
    <span aria-hidden="true" class="member-header__initials">{{
      initialsOf(member.name)
    }}</span>
    <p ref="identity" tabindex="-1" class="member-header__identity">
      {{ t("members.acting", { member: describe(member) }) }}
    </p>
    <AppButton class="member-header__change" @click="emit('change')">{{
      t("members.change")
    }}</AppButton>
  </div>
</template>

<style scoped>
.member-header {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: var(--space-3);
  align-items: center;
}

.member-header__initials {
  display: grid;
  place-items: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  font-weight: var(--font-weight-strong);
  color: var(--colour-on-action);
  background: var(--colour-action);
  border-radius: 50%;
}

.member-header__identity {
  margin: 0;
  font-weight: var(--font-weight-strong);
}

.member-header__identity:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.member-header :deep(.member-header__change) {
  padding-inline: var(--space-4);
  color: var(--colour-action);
  background: var(--colour-paper);
  border: 2px solid var(--colour-action);
}
</style>
