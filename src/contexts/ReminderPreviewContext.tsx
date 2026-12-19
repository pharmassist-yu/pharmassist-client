import { createContext, type ReactNode, useContext, useState } from 'react';

type ReminderPreviewContextValue = {
  simulatedTime: string | null;
  setSimulatedTime: (time: string | null) => void;
};

const ReminderPreviewContext = createContext<ReminderPreviewContextValue | null>(null);

export function ReminderPreviewProvider({ children }: { children: ReactNode }) {
  const [simulatedTime, setSimulatedTime] = useState<string | null>(null);

  return (
    <ReminderPreviewContext.Provider value={{ simulatedTime, setSimulatedTime }}>
      {children}
    </ReminderPreviewContext.Provider>
  );
}

export function useReminderPreview() {
  const context = useContext(ReminderPreviewContext);

  if (!context) {
    throw new Error('useReminderPreview must be used within ReminderPreviewProvider');
  }

  return context;
}
