"use client";

import React from 'react';
import TopBar from './TopBar';
import { useIsMobile } from '@/hooks/use-mobile';
import CreateJourneyDialog from './CreateJourneyDialog';
import { useCreateJourneyDialog } from '@/contexts/CreateJourneyDialogContext';
import { ThreadTitleProvider } from '@/contexts/ThreadTitleContext';
import AppFooter from './AppFooter';
import { useTranslation } from 'react-i18next';
import ScrollToTopButton from './ScrollToTopButton'; // Keep for mobile
import DraggableScrollbar from './DraggableScrollbar'; // Import the new DraggableScrollbar
import { Outlet } from 'react-router-dom';

// No props: children come from the router Outlet.
const AppLayout: React.FC = () => {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { isCreateJourneyDialogOpen, setIsCreateJourneyDialogOpen } = useCreateJourneyDialog();

  return (
    <ThreadTitleProvider>
      <div className="flex flex-col min-h-screen bg-background">
        <TopBar
          setIsCreateJourneyDialogOpen={setIsCreateJourneyDialogOpen}
        />
        <div className="flex flex-grow">
          <main className="flex-grow w-full">
            <Outlet />
          </main>
        </div>

        <CreateJourneyDialog
          isOpen={isCreateJourneyDialogOpen}
          onClose={() => setIsCreateJourneyDialogOpen(false)}
        />
        <AppFooter />
        {isMobile ? <ScrollToTopButton /> : <DraggableScrollbar />} {/* Conditional rendering */}
      </div>
    </ThreadTitleProvider>
  );
};

export default AppLayout;