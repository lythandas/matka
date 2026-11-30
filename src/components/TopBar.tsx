"use client";

import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from "@/components/ui/sheet"; // Import SheetHeader, SheetTitle
import { Menu, Compass, Plus, ChevronDown, Wrench, Users } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import UserProfileDropdown from '@/components/UserProfileDropdown';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAuth } from '@/contexts/AuthContext';
import { useJourneys } from '@/contexts/JourneyContext';
import { useNavigate } from 'react-router-dom';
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
import { useTranslation } from 'react-i18next';

interface TopBarProps {
  setIsCreateJourneyDialogOpen: (isOpen: boolean) => void;
}

const TopBar: React.FC<TopBarProps> = ({ setIsCreateJourneyDialogOpen }) => {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const { journeys, selectedJourney, setSelectedJourney, loadingJourneys, fetchJourneys } = useJourneys();

  const [isManageJourneyDialogOpen, setIsManageJourneyDialogOpen] = useState<boolean>(false);

  const canManageSelectedJourney = isAuthenticated && selectedJourney && (user?.id === selectedJourney.user_id || user?.isAdmin);
  const canCreateJourney = isAuthenticated;

  const renderJourneyDropdown = (isMobileView: boolean) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className={cn(
            "justify-between text-base font-semibold flex items-center",
            isMobileView ? "w-full min-w-0" : "min-w-[150px]",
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
      <DropdownMenuContent className={isMobileView ? "w-full" : "w-56"} align={isMobileView ? "start" : "end"}>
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
    <div className="flex items-center justify-between py-4 px-4 sm:px-6 lg:px-8 border-b border-border bg-background sticky top-0 z-30 relative">
      <div className="flex items-center space-x-4">
        {isMobile && (
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit">
                <Menu className="h-6 w-6" />
                <span className="sr-only">{t('topBar.toggleMenu')}</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 p-0 flex flex-col">
              <SheetHeader className="p-4 pb-2"> {/* Added SheetHeader */}
                <SheetTitle className="text-xl font-bold">{t('topBar.navigation')}</SheetTitle> {/* Added SheetTitle */}
              </SheetHeader>
              <nav className="flex-grow p-4 space-y-2">
                {isAuthenticated && (
                  <>
                    <Button
                      variant="ghost"
                      className="w-full justify-start text-lg font-semibold"
                      onClick={() => { navigate('/'); }}
                    >
                      {t('topBar.journeys')}
                    </Button>
                    {renderJourneyDropdown(true)}
                    {canManageSelectedJourney && (
                      <Button
                        variant="ghost"
                        className="w-full justify-start text-lg font-semibold"
                        onClick={() => setIsManageJourneyDialogOpen(true)}
                      >
                        <Wrench className="mr-2 h-4 w-4" /> {t('topBar.manageJourney')}
                      </Button>
                    )}
                    {user?.isAdmin && (
                      <Button
                        variant="ghost"
                        className="w-full justify-start text-lg font-semibold"
                        onClick={() => navigate('/admin')}
                      >
                        <Users className="mr-2 h-4 w-4" /> {t('topBar.administration')}
                      </Button>
                    )}
                  </>
                )}
              </nav>
            </SheetContent>
          </Sheet>
        )}
        <div className="flex items-center">
          <Compass className="mr-2 h-6 w-6 text-foreground" />
          <h1 className="text-2xl font-extrabold text-foreground">{t('app.name')}</h1>
        </div>
      </div>

      {!isMobile && isAuthenticated && (
        <div className="absolute left-1/2 -translate-x-1/2 flex items-center space-x-2">
          {renderJourneyDropdown(false)}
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
    </div>
  );
};

export default TopBar;