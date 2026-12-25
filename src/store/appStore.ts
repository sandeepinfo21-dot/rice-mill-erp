import { create } from 'zustand';
import { Language, translations, TranslationKey } from '@/i18n/translations';
import { WeightUnit } from '@/lib/formatters';

export interface ToastItem {
  id: string;
  title: string;
  type: 'success' | 'error' | 'info';
}

interface AppState {
  language: Language;
  weightUnit: WeightUnit;
  sidebarOpen: boolean;
  toasts: ToastItem[];
  setLanguage: (lang: Language) => void;
  setWeightUnit: (unit: WeightUnit) => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  toast: (title: string, type?: ToastItem['type']) => void;
  dismissToast: (id: string) => void;
  t: (key: TranslationKey) => string;
}

const savedLang = (typeof window !== 'undefined' ? (window.localStorage.getItem('erp_lang') as Language) : null) || 'en';
const savedUnit = (typeof window !== 'undefined' ? (window.localStorage.getItem('erp_unit') as WeightUnit) : null) || 'quintal';

export const useAppStore = create<AppState>((set, get) => ({
  language: ['en', 'te', 'hi'].includes(savedLang) ? savedLang : 'en',
  weightUnit: ['kg', 'quintal', 'ton'].includes(savedUnit) ? savedUnit : 'quintal',
  sidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  toasts: [],
  setLanguage: (lang) => {
    window.localStorage.setItem('erp_lang', lang);
    set({ language: lang });
  },
  setWeightUnit: (unit) => {
    window.localStorage.setItem('erp_unit', unit);
    set({ weightUnit: unit });
  },
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  toast: (title, type = 'success') => {
    const id = `${Date.now()}-${Math.random()}`;
    set((s) => ({ toasts: [...s.toasts, { id, title, type }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4200);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  t: (key) => {
    const lang = get().language;
    return translations[lang]?.[key] || translations.en[key] || key;
  },
}));
