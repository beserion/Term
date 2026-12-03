import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface SettingsState {
  activeWarehouseId: number | null;
  activeWarehouseName: string | null;
  setActiveWarehouse: (id: number, name: string) => void;
  clearActiveWarehouse: () => void;
  activePrinterId: number | null;
  activePrinterName: string | null;
  activePrinterIp: string | null;
  activePrinterPort: number | null;
  setActivePrinter: (id: number | null, name: string | null, ipAddress?: string | null, port?: number | null) => void;
  setCustomPrinterIpPort: (ipAddress: string, port: number) => void;
  clearActivePrinter: () => void;
  showLabelPreview: boolean;
  setShowLabelPreview: (show: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      activeWarehouseId: null,
      activeWarehouseName: null,
      setActiveWarehouse: (id, name) => set({ activeWarehouseId: id, activeWarehouseName: name }),
      clearActiveWarehouse: () => set({ activeWarehouseId: null, activeWarehouseName: null }),
      activePrinterId: null,
      activePrinterName: null,
      activePrinterIp: null,
      activePrinterPort: null,
      setActivePrinter: (id, name, ipAddress = null, port = null) =>
        set((state) => ({
          activePrinterId: id,
          activePrinterName: name,
          activePrinterIp: ipAddress ?? (id === state.activePrinterId ? state.activePrinterIp : null),
          activePrinterPort: port ?? (id === state.activePrinterId ? state.activePrinterPort : (state.activePrinterPort || 6101)),
        })),
      setCustomPrinterIpPort: (ipAddress, port) =>
        set((state) => ({
          activePrinterIp: ipAddress,
          activePrinterPort: port,
        })),
      clearActivePrinter: () =>
        set({
          activePrinterId: null,
          activePrinterName: null,
          activePrinterIp: null,
          activePrinterPort: null,
        }),
      showLabelPreview: true,
      setShowLabelPreview: (show: boolean) => set({ showLabelPreview: show }),
    }),
    {
      name: 'terminal-settings',
      storage: createJSONStorage(() => AsyncStorage),
      merge: (persistedState: any, currentState: SettingsState) => ({
        ...currentState,
        ...(persistedState as any),
        showLabelPreview: (persistedState as any)?.showLabelPreview !== false,
      }),
    }
  )
);
