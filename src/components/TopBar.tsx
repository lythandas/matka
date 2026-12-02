"use client";

import React, { useRef, useState } from 'react';
import { Button } from "@/components/ui/button";
import { Compass, Plus, ChevronDown, Wrench } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import UserProfileDropdown from '@/components/UserProfileDropdown';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAuth } from '@/contexts/AuthContext';
import { useJourneys } from '@/contexts/JourneyContext';
import JourneyDrawer from '@/components/JourneyDrawer';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from '@/lib/utils';
import ManageJourneyDialog from './ManageJourneyDialog';
import { useThreadTitle } from '@/contexts/ThreadTitleContext';
import { useTranslation } from 'react-i18next';

interface TopBarProps {
  setIsCreateJourneyDialogOpen: (isOpen: boolean) => void;
}

const TopBar: React.FC<TopBarProps> = ({ setIsCreateJourneyDialogOpen }) => {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { threadTitleVisible } = useThreadTitle();
  const { isAuthenticated, user } = useAuth();
  const { journeys, selectedJourney, setSelectedJourney, loadingJourneys, fetchJourneys } = useJourneys();

  const [isManageJourneyDialogOpen, setIsManageJourneyDialogOpen] = useState<boolean>(false);

  const canManageSelectedJourney = isAuthenticated && selectedJourney && (user?.id === selectedJourney.user_id || user?.isAdmin);
  const canCreateJourney = isAuthenticated;

  // Desktop: centered journey dropdown in the top bar.
  const renderJourneyDropdown = () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className={cn(
            "justify-between text-base font-semibold flex items-center",
            "min-w-[150px]",
            "bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
            "hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit"
          )}
        >
          <span className="min-w-0 flex-1 truncate">
            {selectedJourney ? selectedJourney.name : t('topBar.selectJourney')}
          </span>
          <ChevronDown className="ml-2 h-4 w-4 shrink-0" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="end">
        <DropdownMenuLabel>{t('topBar.journeys')}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {loadingJourneys ? (
          <DropdownMenuItem disabled>{t('common.loadingJourneys')}</DropdownMenuItem>
        ) : (
          journeys.map((journey) => (
            <DropdownMenuItem
              key={journey.id}
              onClick={() => {
                setSelectedJourney(journey);
              }}
              className={cn(
                selectedJourney?.id === journey.id ? "bg-accent text-accent-foreground" : "",
                "min-w-0"
              )}
            >
              <span className="min-w-0 truncate">{journey.name}</span>
            </DropdownMenuItem>
          ))
        )}
        {canCreateJourney && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => {
              setIsCreateJourneyDialogOpen(true);
            }}>
              <Plus className="mr-2 h-4 w-4" /> {t('topBar.createNewJourney')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <>
      <div className="sticky top-0 z-30 border-b border-border bg-background">
        {isMobile && isAuthenticated ? (
          <JourneyDrawer
            journeys={journeys}
            selectedJourney={selectedJourney}
            onSelectJourney={setSelectedJourney}
            loadingJourneys={loadingJourneys}
            canManage={!!canManageSelectedJourney}
            onManage={() => setIsManageJourneyDialogOpen(true)}
            canCreate={canCreateJourney}
            onCreate={() => setIsCreateJourneyDialogOpen(true)}
            right={<UserProfileDropdown />}
            showJourneyName={!threadTitleVisible}
          />
        ) : (
          <div className="relative flex items-center justify-between gap-2 py-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center">
              <Compass className="mr-2 h-6 w-6 text-foreground" />
              <h1 className="text-2xl font-extrabold text-foreground">{t('app.name')}</h1>
            </div>

            {!isMobile && isAuthenticated && (
              <div className="absolute left-1/2 -translate-x-1/2 flex items-center space-x-2">
                {renderJourneyDropdown()}
                {canManageSelectedJourney && (
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => setIsManageJourneyDialogOpen(true)}
                    className="hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit"
                  >
                    <Wrench className="h-4 w-4" />
                    <span className="sr-only">{t('topBar.manageJourney')}</span>
                  </Button>
                )}
              </div>
            )}

            <div className="flex items-center space-x-2">
              <UserProfileDropdown />
            </div>
          </div>
        )}
      </div>

      {selectedJourney && (
        <ManageJourneyDialog
          isOpen={isManageJourneyDialogOpen}
          onClose={() => setIsManageJourneyDialogOpen(false)}
          journey={selectedJourney}
          onJourneyUpdated={() => {
            fetchJourneys();
          }}
        />
      )}
    </>
  );
};

export default TopBar;