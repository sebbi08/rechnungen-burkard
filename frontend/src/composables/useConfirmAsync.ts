import { useConfirm } from "primevue/useconfirm";
import { useI18n } from "vue-i18n";

/** A yes/no confirmation that can be awaited. `defaultFocus: "reject"` puts
 *  the focus on Cancel, for a question that exists to stop a habit: an Enter
 *  pressed out of routine then does not answer it with yes. */
export function useConfirmAsync() {
  const confirm = useConfirm();
  const { t } = useI18n();

  return (
    message: string,
    { defaultFocus = "accept" }: { defaultFocus?: "accept" | "reject" } = {},
  ): Promise<boolean> =>
    new Promise((resolve) => {
      confirm.require({
        header: t("confirmTitle"),
        message,
        icon: "pi pi-exclamation-triangle",
        defaultFocus,
        rejectProps: { label: t("cancel"), severity: "secondary", outlined: true },
        acceptProps: { label: t("yes") },
        accept: () => resolve(true),
        reject: () => resolve(false),
        onHide: () => resolve(false),
      });
    });
}
