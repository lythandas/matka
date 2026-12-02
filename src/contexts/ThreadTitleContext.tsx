"use client";

import React, { createContext, useContext, useState } from 'react';

interface ThreadTitleContextValue {
  /**
   * Is the in-page journey title (thread header in Index) currently visible
   * in the viewport? The mobile top bar shows the journey name only when
   * this is false, to avoid displaying it twice.
   */
  threadTitleVisible: boolean;
  setThreadTitleVisible: (visible: boolean) => void;
}

const ThreadTitleContext = createContext<ThreadTitleContextValue>({
  threadTitleVisible: true,
  setThreadTitleVisible: () => {},
});

export const useThreadTitle = () => useContext(ThreadTitleContext);

export const ThreadTitleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [threadTitleVisible, setThreadTitleVisible] = useState<boolean>(true);
  return (
    <ThreadTitleContext.Provider value={{ threadTitleVisible, setThreadTitleVisible }}>
      {children}
    </ThreadTitleContext.Provider>
  );
};
