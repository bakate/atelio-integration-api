<script setup lang="ts">
import { useI18n } from "vue-i18n";
import AppButton from "../design/AppButton.vue";
import LoadingShape from "../design/LoadingShape.vue";
import SkeletonBlock from "../design/SkeletonBlock.vue";
import type { Member } from "../entry-point/v2.ts";
import { useMemberDescription } from "./member-description.ts";
import { useMemberPicker } from "./use-member-picker.ts";

const emit = defineEmits<{ picked: [] }>();

const SKELETON_MEMBERS = 3;

const { t } = useI18n();
const describe = useMemberDescription();
const { listing, actingMember, failed, pickedId, list, pick } =
  useMemberPicker();

const pickAndCollapse = async (member: Member) => {
  const { outcome } = await pick(member);
  if (outcome === "opened") emit("picked");
};
</script>

<template>
  <section class="member-picker" aria-labelledby="member-picker-title">
    <h2 id="member-picker-title" class="member-picker__title">
      {{ t("members.title") }}
    </h2>
    <p class="member-picker__notice">{{ t("members.synthetic") }}</p>
    <LoadingShape v-if="!listing" :sentence="t('members.listing')">
      <div class="member-picker__members">
        <SkeletonBlock
          v-for="skeleton in SKELETON_MEMBERS"
          :key="skeleton"
          class="member-picker__skeleton-member"
          data-shape="member"
        />
      </div>
    </LoadingShape>
    <template v-else-if="listing.outcome === 'failed'">
      <p class="member-picker__failed">{{ t("members.listingFailed") }}</p>
      <AppButton @click="list">{{ t("members.retry") }}</AppButton>
    </template>
    <ul v-else class="member-picker__members">
      <li v-for="member in listing.members" :key="member.id">
        <AppButton
          :aria-pressed="member.id === pickedId"
          class="member-picker__member"
          @click="pickAndCollapse(member)"
        >
          {{ describe(member) }}
        </AppButton>
      </li>
    </ul>
    <p class="member-picker__acting" aria-live="polite">
      <template v-if="actingMember">
        {{ t("members.acting", { member: describe(actingMember) }) }}
      </template>
      <template v-else-if="failed">
        {{ t("members.pickingFailed") }}
      </template>
    </p>
  </section>
</template>

<style scoped>
.member-picker {
  display: grid;
  gap: var(--space-4);
}

.member-picker__title {
  margin: 0;
  font-size: var(--font-size-body);
}

.member-picker__notice {
  margin: 0;
  color: var(--colour-muted-ink);
}

.member-picker__failed {
  margin: 0;
  color: var(--colour-failed);
}

.member-picker__members {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.member-picker__skeleton-member {
  block-size: var(--touch-target);
}

.member-picker :deep(.member-picker__member) {
  inline-size: 100%;
  text-align: start;
  color: var(--colour-ink);
  background: var(--colour-surface);
  border: 2px solid transparent;
}

.member-picker :deep(.member-picker__member[aria-pressed="true"]) {
  border-color: var(--colour-action);
}

.member-picker__acting {
  margin: 0;
  font-weight: var(--font-weight-strong);
}
</style>
