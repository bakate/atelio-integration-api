import { computed, onMounted, ref } from "vue";
import {
  actingMember,
  type Member,
  openDemoSession,
} from "../entry-point/v2.ts";
import { type Listing, listMembersToPick } from "./members-to-pick.ts";

export const useMemberPicker = () => {
  const listing = ref<Listing>();
  const openingFor = ref<number>();
  const failed = ref(false);

  const list = async () => {
    listing.value = undefined;
    listing.value = await listMembersToPick();
  };

  const pick = async ({ id }: Member) => {
    openingFor.value = id;
    failed.value = false;
    const { outcome } = await openDemoSession(id);
    if (outcome === "overtaken") return;
    openingFor.value = undefined;
    failed.value = outcome === "failed";
  };

  onMounted(list);

  return {
    listing,
    actingMember,
    failed,
    pickedId: computed(() => openingFor.value ?? actingMember.value?.id),
    list,
    pick,
  };
};
