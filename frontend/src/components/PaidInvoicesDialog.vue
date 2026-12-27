<script setup lang="ts">
import Button from "primevue/button";
import DatePicker from "primevue/datepicker";
import Dialog from "primevue/dialog";
import SelectButton from "primevue/selectbutton";
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { bulkDownload } from "@/api/endpoints";
import { ApiError } from "@/api/http";
import { messageState, showMessage } from "@/composables/useMessage";
import { useErrorToast } from "@/composables/useErrorToast";
import { downloadBlob } from "@/lib/download";
import { halfYearText } from "@/lib/halfYear";

const props = defineProps<{ initialYear: number; initialHalf: number }>();
const visible = defineModel<boolean>("visible", { required: true });

const { t } = useI18n();
const { showError } = useErrorToast();

const year = ref<Date | null>(null);
const half = ref(1);
const halves = [
  { value: 1, label: "H1" },
  { value: 2, label: "H2" },
];
const downloading = ref(false);

// every opening starts from the overview's half-year again, also after a
// failed try
watch(visible, (open) => {
  if (!open) {
    return;
  }
  year.value = new Date(props.initialYear, 0, 1);
  half.value = props.initialHalf;
});

async function download(): Promise<void> {
  if (!year.value) {
    return;
  }
  const y = year.value.getFullYear();
  const h = half.value;
  downloading.value = true;
  try {
    const { blob, fileName } = await bulkDownload("Normal", y, h);
    downloadBlob(blob, fileName);
    visible.value = false;
  } catch (error) {
    if (error instanceof ApiError && error.code === "NoPaidGraveInvoices") {
      showMessage(t("paidInvoicesTitle"), t("bulkNothingPaid", [halfYearText(y, h)]), "info");
    } else {
      showError(error);
    }
  } finally {
    downloading.value = false;
  }
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :close-on-escape="!messageState.visible"
    :header="t('paidInvoicesTitle')"
    :style="{ width: '22rem' }"
    :breakpoints="{ '640px': '100vw' }"
  >
    <div class="grid grid-cols-2 gap-4">
      <div class="flex flex-col gap-2">
        <label for="paidInvoicesYear" class="font-medium">{{ t("year") }}</label>
        <DatePicker
          v-model="year"
          input-id="paidInvoicesYear"
          view="year"
          date-format="yy"
          show-icon
          fluid
        />
      </div>
      <div class="flex flex-col gap-2">
        <span class="font-medium">{{ t("halfYear") }}</span>
        <SelectButton
          v-model="half"
          :options="halves"
          option-label="label"
          option-value="value"
          :allow-empty="false"
          :aria-label="t('halfYear')"
        />
      </div>
    </div>
    <template #footer>
      <Button :label="t('cancel')" severity="secondary" text @click="visible = false" />
      <Button
        :label="t('downloadNow')"
        icon="pi pi-download"
        :loading="downloading"
        :disabled="year == null"
        @click="download"
      />
    </template>
  </Dialog>
</template>
