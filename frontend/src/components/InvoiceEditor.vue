<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";
import Button from "primevue/button";
import Drawer from "primevue/drawer";
import Message from "primevue/message";
import ProgressSpinner from "primevue/progressspinner";
import Textarea from "primevue/textarea";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import {
  createInvoice,
  createQuote,
  createQuoteRevision,
  createRevision,
  fetchInvoiceIntroText,
  fetchInvoiceLines,
  fetchQuoteIntroText,
  fetchQuoteLines,
  type InvoiceLineInput,
} from "@/api/endpoints";
import type { Recipient } from "@/api/generated";
import { ApiError } from "@/api/http";
import { loadItemVatRates } from "@/api/queries";
import { useBlocking } from "@/composables/useBlocking";
import { useConfirmAsync } from "@/composables/useConfirmAsync";
import { useDiscardGuard } from "@/composables/useDiscardGuard";
import { useDrawerFocus } from "@/composables/useDrawerFocus";
import { useErrorToast } from "@/composables/useErrorToast";
import { graveLinkedItemQuery, useGraveItems } from "@/composables/useGraveItems";
import { type GraveDraft, toGraveDraft } from "@/lib/graveDraft";
import { type DraftLine, newLine, toLineInputs } from "@/lib/lines";
import { priceFieldValue } from "@/lib/money";
import LineEditor from "./LineEditor.vue";
import RecipientCard from "./RecipientCard.vue";
import RecipientPicker from "./RecipientPicker.vue";

const props = withDefaults(
  defineProps<{
    /** The invoice or quote to revise (any row of its chain), or null for a new one. */
    target: { id: number; recipientId: number } | null;
    /** A quote is entered exactly like an ordinary invoice; only the calls differ. */
    kind?: "invoice" | "quote";
  }>(),
  { kind: "invoice" },
);
const visible = defineModel<boolean>("visible", { required: true });
// The editor has closed, its draft given up for a new grave the host opens.
const emit = defineEmits<{ createGrave: [draft: GraveDraft] }>();

const { t } = useI18n();
const title = computed(() =>
  props.kind === "quote"
    ? t(props.target ? "editQuote" : "createQuote")
    : t(props.target ? "editInvoice" : "createInvoice"),
);
const { showError } = useErrorToast();
const drawerFocus = useDrawerFocus();
const formEl = ref<HTMLFormElement | null>(null);
const { run } = useBlocking();
const queryClient = useQueryClient();
const router = useRouter();

const recipientId = ref<number | null>(null);
const pickedRecipient = ref<Recipient | null>(null);
const introText = ref("");
const lines = ref<DraftLine[]>([]);
const loading = ref(false);
// What the user can change. A new invoice's recipient is left out: the picker
// fills it in by itself, after the editor has opened.
const discard = useDiscardGuard(visible, () => ({
  recipient: props.target ? recipientId.value : null,
  introText: introText.value,
  lines: lines.value.map(({ itemId, count, unitPrice, priceIncludesVat, comment }) => ({
    itemId,
    count,
    unitPrice,
    priceIncludesVat,
    comment,
  })),
}));
// A new ordinary invoice for items graves use was most likely meant to be a
// grave: it is billed every half-year, and an invoice once created can no
// longer be deleted. Quotes and revisions are left alone.
const checksGraveItems = computed(() => props.kind === "invoice" && !props.target);
const pickedItemIds = computed(() =>
  checksGraveItems.value
    ? [...new Set(lines.value.flatMap((line) => (line.itemId == null ? [] : [line.itemId])))]
    : [],
);
const linkedItems = useGraveItems(pickedItemIds);
const itemName = (item: { Number: string; Description: string }): string =>
  `${item.Number} ${item.Description}`.trim();
const graveItemNames = computed(() =>
  pickedItemIds.value.flatMap((id) => {
    const item = linkedItems.value.get(id);
    return item ? [itemName(item)] : [];
  }),
);
const confirm = useConfirmAsync();
let confirming = false;

/** Asks before an invoice for items graves use is created. It does not go by
 *  the warning, which may not have loaded yet: it waits for the answers, and a
 *  failed one stops the save rather than letting it through unasked. */
async function confirmedGraveItems(): Promise<boolean> {
  const items = await Promise.all(
    pickedItemIds.value.map((id) => queryClient.fetchQuery(graveLinkedItemQuery(id))),
  );
  const names = items.flatMap((item) => (item ? [itemName(item)] : []));
  return (
    names.length === 0 ||
    confirm(t("confirmGraveItemInvoice", names.length), { defaultFocus: "reject" })
  );
}
// The draft handed to a new grave, sent once the drawer has gone: the grave
// editor opening over it would lose its focus to the button this one returns to.
let graveDraft: GraveDraft | null = null;

function createGraveInstead(): void {
  const recipient = pickedRecipient.value?.Id === recipientId.value ? pickedRecipient.value : null;
  graveDraft = toGraveDraft(recipient, lines.value);
  // nothing is lost: the grave editor takes the draft over
  discard.markClean();
  visible.value = false;
}

function afterHide(): void {
  drawerFocus.restore();
  const draft = graveDraft;
  graveDraft = null;
  if (draft) {
    emit("createGrave", draft);
  }
}

// Which opening a load belongs to: lines that arrive after the drawer was
// closed, or reopened for another invoice or a new one, are dropped (GraveEditor).
let opening = 0;

watch(visible, async (open) => {
  const current = ++opening;
  if (open) {
    drawerFocus.remember();
    // a draft still waiting for the last opening's drawer to go belongs to that
    // opening: handed over on this one's close, it would open a grave unasked
    graveDraft = null;
  }
  if (!open) {
    loading.value = false;
    return;
  }
  recipientId.value = props.target?.recipientId ?? null;
  introText.value = "";
  lines.value = [newLine()];
  if (!props.target) {
    discard.markClean();
    return;
  }
  loading.value = true;
  try {
    const quote = props.kind === "quote";
    const [existing, intro, rates] = await Promise.all([
      quote ? fetchQuoteLines(props.target.id) : fetchInvoiceLines(props.target.id),
      quote ? fetchQuoteIntroText(props.target.id) : fetchInvoiceIntroText(props.target.id),
      loadItemVatRates(queryClient),
    ]);
    if (current !== opening) {
      return;
    }
    introText.value = intro;
    lines.value = existing
      .slice()
      .sort((a, b) => a.LineNumber - b.LineNumber)
      .map((line) =>
        newLine({
          itemId: line.ItemId,
          count: line.Count,
          // a line entered VAT-included stores its gross: edit exactly that. An
          // older flagged line has only a net, so it is shown grossed up with
          // the item's current rate (what the backend converts with)
          unitPrice:
            line.GrossUnitPrice ??
            priceFieldValue(
              line.UnitPrice,
              line.PriceIncludesVat,
              (line.ItemId != null ? rates.get(line.ItemId) : undefined) ?? line.VatRate,
            ),
          priceIncludesVat: line.PriceIncludesVat,
          comment: line.Comment,
        }),
      );
    discard.markClean();
  } catch (error) {
    if (current === opening) {
      showError(error);
      visible.value = false;
    }
  } finally {
    if (current === opening) {
      loading.value = false;
      void drawerFocus.focusFirst(formEl.value);
    }
  }
});

async function save(): Promise<void> {
  // a click landing while the drawer slides out after a save
  if (!visible.value) {
    return;
  }
  let inputs: InvoiceLineInput[];
  try {
    inputs = toLineInputs(lines.value, { ordinary: true });
  } catch (error) {
    showError(error);
    return;
  }
  const target = props.target;
  // with no recipient chosen the backend answered "not found", which blamed
  // a record instead of the missing choice
  if (recipientId.value == null) {
    showError(new ApiError("RecipientRequired"));
    return;
  }
  const recipient = recipientId.value;
  const intro = introText.value;
  // a second Save while the question is on its way asks no second time
  if (confirming) {
    return;
  }
  confirming = true;
  try {
    if (!(await confirmedGraveItems())) {
      return;
    }
  } catch (error) {
    showError(error);
    return;
  } finally {
    confirming = false;
  }
  try {
    // The refetch runs under the overlay too: a drawer left open while the lists
    // reload, with the busy guard already released, takes a second Save and
    // creates the invoice twice.
    const quote = props.kind === "quote";
    // a new one is opened on its page; a revision stays where it was made
    const created = await run(t(quote ? "quoteRunning" : "invoiceRunning"), async () => {
      let id: number | null = null;
      if (quote) {
        if (target) {
          await createQuoteRevision(target.id, recipient, intro, inputs);
        } else {
          id = await createQuote(recipient, intro, inputs);
        }
      } else if (target) {
        await createRevision(target.id, recipient, intro, inputs);
      } else {
        id = await createInvoice(recipient, intro, inputs);
      }
      await queryClient.invalidateQueries();
      return id;
    });
    visible.value = false;
    if (created != null) {
      await router.push(quote ? `/quotes/${created}` : `/invoices/${created}`);
    }
  } catch (error) {
    showError(error);
  }
}
</script>

<template>
  <Drawer
    :visible="visible"
    :close-on-escape="false"
    position="right"
    :header="title"
    :aria-label="title"
    :style="{ width: 'min(100vw, 60rem)' }"
    @after-show="drawerFocus.focusFirst(formEl)"
    @after-hide="afterHide"
    @update:visible="discard.onVisibleChange"
    @keydown.capture="drawerFocus.onKeydown($event, discard.requestClose)"
  >
    <div v-if="loading" class="flex justify-center p-10"><ProgressSpinner /></div>
    <form ref="formEl" v-else id="invoiceForm" class="flex flex-col gap-6" @submit.prevent="save">
      <div class="flex flex-col gap-2">
        <label for="invoiceRecipient" class="font-medium">{{ t("menuRecipients") }}</label>
        <RecipientPicker
          v-model="recipientId"
          input-id="invoiceRecipient"
          :default-to-newest="!target"
          @selected="pickedRecipient = $event"
        />
        <RecipientCard
          v-if="pickedRecipient"
          :number="pickedRecipient.Number"
          :name="pickedRecipient.Name"
          :address="pickedRecipient.Address"
        />
      </div>
      <div class="flex flex-col gap-2">
        <label for="invoiceIntroText" class="font-medium">{{ t("introText") }}</label>
        <Textarea
          id="invoiceIntroText"
          v-model="introText"
          rows="2"
          auto-resize
          :placeholder="t('introTextPlaceholder')"
        />
      </div>
      <div class="flex flex-col gap-2">
        <span class="font-medium">{{ t("menuItems") }}</span>
        <Message v-if="graveItemNames.length > 0" severity="warn">
          <div class="flex flex-col items-start gap-2">
            <span>{{
              t("graveItemWarning", { items: graveItemNames.join(", ") }, graveItemNames.length)
            }}</span>
            <Button
              :label="t('createGraveInstead')"
              icon="pi pi-plus"
              severity="warn"
              outlined
              size="small"
              @click="createGraveInstead"
            />
          </div>
        </Message>
        <LineEditor v-model="lines" ordinary />
      </div>
    </form>
    <template #footer>
      <div class="flex justify-end gap-2">
        <Button :label="t('cancel')" severity="secondary" text @click="discard.requestClose" />
        <Button
          type="submit"
          form="invoiceForm"
          :label="t('save')"
          icon="pi pi-check"
          :disabled="loading"
        />
      </div>
    </template>
  </Drawer>
</template>
