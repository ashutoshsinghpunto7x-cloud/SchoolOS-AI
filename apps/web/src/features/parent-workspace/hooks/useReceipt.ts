import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import { useParentLang } from '../lib/ParentLangContext';
import { inAndroidApp, saveFile } from '../lib/saveFile';

/** Saves one or more receipts as PDF files. */
export function useSaveReceipts() {
  const { t } = useParentLang();
  const save = useMutation({
    mutationFn: async (paymentIds: string[]) => {
      for (const id of paymentIds) saveFile(await parentWorkspaceApi.getReceipt(id), `receipt-${id.slice(-6)}.pdf`);
    },
    onError: () => toast.error(t('रसीद नहीं खुली। फिर कोशिश करें।', 'The receipt did not open. Please try again.')),
  });
  return {
    isSaving: save.isPending,
    savingIds: save.isPending ? save.variables : [],
    saveReceipts: (paymentIds: string[]) => {
      if (inAndroidApp()) {
        toast.info(t('ऐप में फ़ाइल सेव नहीं होती। Chrome में fnicschool.com खोलकर सेव करें।', 'The app cannot save files. Open fnicschool.com in Chrome to save it.'));
        return;
      }
      save.mutate(paymentIds);
    },
  };
}
