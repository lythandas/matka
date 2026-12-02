"use client";

import React, { useState, useEffect } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from '@/contexts/AuthContext';
import { LogOut, Settings, User as UserIcon, Users } from 'lucide-react';
import LoginDialog from './LoginDialog';
import RegisterDialog from './RegisterDialog';
import ManageAccountDialog from './ManageAccountDialog';
import AdminPage from '@/pages/AdminPage';
import { getAvatarInitials } from '@/lib/utils';
import { useTranslation } from 'react-i18next'; // Import useTranslation

const UserProfileDropdown: React.FC = () => {
  const { t } = useTranslation(); // Initialize useTranslation
  const { isAuthenticated, user, logout, usersExist } = useAuth();
  const [isLoginDialogOpen, setIsLoginDialogOpen] = useState<boolean>(false);
  const [isRegisterDialogOpen, setIsRegisterDialogOpen] = useState<boolean>(false);
  const [isManageAccountDialogOpen, setIsManageAccountDialogOpen] = useState<boolean>(false);
  const [isAdminPageOpen, setIsAdminPageOpen] = useState<boolean>(false);

  const displayName = user?.name || user?.username;

  useEffect(() => {
    if (import.meta.env.DEV) {
      console.log("UserProfileDropdown: Current user:", user);
      console.log("UserProfileDropdown: Is Admin:", user?.isAdmin);
    }
  }, [user]);

  const handleAuthButtonClick = () => {
    if (isAuthenticated) {
      logout();
    } else {
      if (usersExist === false) {
        setIsRegisterDialogOpen(true);
      } else {
        setIsLoginDialogOpen(true);
      }
    }
  };

  if (!isAuthenticated) {
    return (
      <>
        <Button onClick={handleAuthButtonClick} variant="outline" className="hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit">
          {usersExist === false ? t('auth.register') : t('auth.login')}
        </Button>
        {usersExist === false && isRegisterDialogOpen && (
          <RegisterDialog />
        )}
        {usersExist === true && isLoginDialogOpen && (
          <LoginDialog />
        )}
      </>
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="relative h-10 w-10 rounded-full p-0 hover:ring-2 hover:ring-ring hover:bg-transparent">
            <Avatar className="h-9 w-9">
              {user?.profile_image_url ? (
                <AvatarImage src={user.profile_image_url} alt={displayName} />
              ) : (
                <AvatarFallback className="bg-primary text-primary-foreground">
                  {getAvatarInitials(user?.name, user?.username)}
                </AvatarFallback>
              )}
            </Avatar>
            <span className="sr-only">{t('userProfileDropdown.openUserMenu')}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56" align="end" forceMount>
          <DropdownMenuLabel className="font-normal">
            <div className="flex flex-col space-y-1">
              <p className="text-sm font-medium leading-none">{displayName}</p>
              <p className="text-xs leading-none text-muted-foreground">@{user?.username}</p>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {user?.isAdmin && ( // Only show Admin link if user is an admin
            <DropdownMenuItem onClick={() => setIsAdminPageOpen(true)}>
              <Users className="mr-2 h-4 w-4" />
              <span>{t('userProfileDropdown.administration')}</span>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => setIsManageAccountDialogOpen(true)}>
            <Settings className="mr-2 h-4 w-4" />
            <span>{t('userProfileDropdown.manageAccount')}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={logout}>
            <LogOut className="mr-2 h-4 w-4" />
            <span>{t('userProfileDropdown.logOut')}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {user && (
        <ManageAccountDialog
          isOpen={isManageAccountDialogOpen}
          onClose={() => setIsManageAccountDialogOpen(false)}
          currentUser={user}
        />
      )}

      {user?.isAdmin && (
        <AdminPage
          isOpen={isAdminPageOpen}
          onClose={() => setIsAdminPageOpen(false)}
        />
      )}
    </>
  );
};

export default UserProfileDropdown;