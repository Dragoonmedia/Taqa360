// رسايل البرنامج جوه الصفحة، بدل نافذة المتصفح القديمة (alert / confirm).
// الرسم نفسه في components/ui/NotifyHost.tsx

export type NoticeKind = "error" | "success";
export type Notice = { id: number; text: string; kind: NoticeKind };
export type Question = { text: string; answer: (yes: boolean) => void };

type State = { notices: Notice[]; question: Question | null };
let state: State = { notices: [], question: null };
const listeners = new Set<() => void>();
let nextId = 1;

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export const getNotifyState = () => state;
export function subscribeNotify(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function dismiss(id: number) {
  set({ notices: state.notices.filter((n) => n.id !== id) });
}

export function notify(text: unknown, kind: NoticeKind = "error") {
  const id = nextId++;
  const t = String(text || "حصل خطأ");
  set({ notices: [...state.notices.filter((n) => n.text !== t), { id, text: t, kind }].slice(-3) });
  setTimeout(() => dismiss(id), kind === "success" ? 6000 : 12000);
}

/** سؤال «متأكد؟» جوه الصفحة. بيرجع true لو داس تأكيد */
export function askConfirm(text: string): Promise<boolean> {
  state.question?.answer(false);
  return new Promise((resolve) => {
    set({
      question: {
        text,
        answer: (yes) => {
          set({ question: null });
          resolve(yes);
        },
      },
    });
  });
}
