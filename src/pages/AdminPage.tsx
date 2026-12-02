"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Plus, X, Trash2, KeyRound, Wrench, Globe, Map } from 'lucide-react'; // Added Wrench and Globe icons
import { useAuth } from '@/contexts/AuthContext';
import { showError, showSuccess } from '@/utils/toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import CreateUserDialog from '@/components/CreateUserDialog';
import ResetPasswordDialog from '@/components/ResetPasswordDialog';
import ManageJourneyDialog from '@/components/ManageJourneyDialog'; // Import ManageJourneyDialog
import { format } from 'date-fns'; // Ensure format is imported
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getAvatarInitials } from '@/lib/utils';
import { API_BASE_URL } from '@/config/api';
import { User, Journey } from '@/types'; // Import Journey type
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useTranslation } from 'react-i18next'; // Import useTranslation
import { getDateFnsLocale } from '@/utils/date-locales'; // Import the locale utility
import { useJourneys } from '@/contexts/JourneyContext'; // Import useJourneys
import { useIsMobile } from '@/hooks/use-mobile'; // Import useIsMobile

interface AdminPageProps {
  isOpen: boolean;
  onClose: () => void;
}

const AdminPage: React.FC<AdminPageProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation(); // Initialize useTranslation
  const { user: currentUser, token } = useAuth();
  const { fetchJourneys: fetchAllJourneysForContext } = useJourneys(); // Get fetchJourneys from context
  const currentLocale = getDateFnsLocale();
  const isMobile = useIsMobile(); // Initialize useIsMobile hook

  const [users, setUsers] = useState<User[]>([]);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(true);
  const [isCreateUserDialogOpen, setIsCreateUserDialogOpen] = useState<boolean>(false);
  const [isResetPasswordDialogOpen, setIsResetPasswordDialogOpen] = useState<boolean>(false);
  const [userToResetPassword, setUserToResetPassword] = useState<{ id: string; username: string } | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState<boolean>(false);

  const [journeys, setJourneys] = useState<Journey[]>([]); // New state for journeys
  const [loadingJourneys, setLoadingJourneys] = useState<boolean>(true); // New state for loading journeys
  const [isManageJourneyDialogOpen, setIsManageJourneyDialogOpen] = useState<boolean>(false); // New state for manage journey dialog
  const [journeyToManage, setJourneyToManage] = useState<Journey | null>(null); // New state for journey to manage
  const [isDeletingJourney, setIsDeletingJourney] = useState<boolean>(false);

  // Map tiles settings (light/dark tile URL templates, stored server-side
  // in app_settings — the provider key, if any, is part of the URL).
  const [mapTiles, setMapTiles] = useState<{ light: string; dark: string }>({ light: '', dark: '' });
  const [loadingMapTiles, setLoadingMapTiles] = useState<boolean>(true);
  const [isSavingMapTiles, setIsSavingMapTiles] = useState<boolean>(false); // New state for deleting journey

  const fetchUsers = useCallback(async () => {
    if (!token || !currentUser?.isAdmin) {
      setLoadingUsers(false);
      return;
    }
    setLoadingUsers(true);
    try {
      const response = await fetch(`${API_BASE_URL}/users`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        throw new Error(t('common.failedToFetchUsers')); // Translated error
      }
      const data: User[] = await response.json();
      setUsers(data);
    } catch (error) {
      console.error('Error fetching users:', error);
      showError(t('common.failedToLoadUsers')); // Translated error
    } finally {
      setLoadingUsers(false);
    }
  }, [token, currentUser, t]);

  const fetchJourneys = useCallback(async () => { // New function to fetch journeys
    if (!token || !currentUser?.isAdmin) {
      setLoadingJourneys(false);
      return;
    }
    setLoadingJourneys(true);
    try {
      // Use the new admin-specific endpoint to fetch all journeys
      const response = await fetch(`${API_BASE_URL}/journeys/admin`, { // Corrected endpoint path
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        throw new Error(t('common.failedToFetchJourneys')); // Translated error
      }
      const data: Journey[] = await response.json();
      setJourneys(data);
    } catch (error) {
      console.error('Error fetching journeys:', error);
      showError(t('common.failedToLoadJourneys')); // Translated error
    } finally {
      setLoadingJourneys(false);
    }
  }, [token, currentUser, t]);

  const fetchMapTiles = useCallback(async () => {
    if (!token || !currentUser?.isAdmin) {
      setLoadingMapTiles(false);
      return;
    }
    setLoadingMapTiles(true);
    try {
      const response = await fetch(`${API_BASE_URL}/settings/map-tiles`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      const data: { light: string; dark: string } = await response.json();
      setMapTiles({ light: data.light ?? '', dark: data.dark ?? '' });
    } catch (error) {
      console.error('Error fetching map tiles settings:', error);
      showError(t('adminPage.failedToLoadMapTiles'));
    } finally {
      setLoadingMapTiles(false);
    }
  }, [token, currentUser, t]);

  const handleSaveMapTiles = async () => {
    if (!token) return;
    setIsSavingMapTiles(true);
    try {
      const response = await fetch(`${API_BASE_URL}/settings/map-tiles`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ light: mapTiles.light, dark: mapTiles.dark }),
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      showSuccess(t('adminPage.mapTilesSaved'));
    } catch (error) {
      console.error('Error saving map tiles settings:', error);
      showError(t('adminPage.failedToSaveMapTiles'));
    } finally {
      setIsSavingMapTiles(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (!currentUser?.isAdmin) {
      // No error toast here: the entry point is only rendered for admins,
      // this is just a safety net.
      onClose();
      return;
    }
    fetchUsers();
    fetchJourneys(); // Fetch journeys when component mounts
    fetchMapTiles();
  }, [isOpen, currentUser, onClose, fetchUsers, fetchJourneys, fetchMapTiles]);

  const handleUserCreated = (newUser: User) => {
    setUsers((prev) => [...prev, newUser]);
  };

  const handleDeleteUser = async (userId: string, username: string) => {
    if (!token || !currentUser?.isAdmin) {
      showError(t('common.authRequiredNotAuthorizedDeleteUsers')); // Translated error
      return;
    }
    if (currentUser.id === userId) {
      showError(t('common.cannotDeleteOwnAdminAccount')); // Translated error
      return;
    }

    setIsDeletingUser(true);
    try {
      const response = await fetch(`${API_BASE_URL}/users/${userId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToDeleteUser')); // Translated error
      }

      showSuccess(t('common.userDeletedSuccessfully', { username })); // Translated success
      setUsers((prev) => prev.filter((user) => user.id !== userId));
    } catch (error) {
      console.error('Error deleting user:', error);
      showError((error as Error).message || t('common.failedToDeleteUser')); // Translated error
    } finally {
      setIsDeletingUser(false);
    }
  };

  const openResetPasswordDialog = (user: User) => {
    setUserToResetPassword({ id: user.id, username: user.username });
    setIsResetPasswordDialogOpen(true);
  };

  const openManageJourneyDialog = (journey: Journey) => { // New function to open manage journey dialog
    setJourneyToManage(journey);
    setIsManageJourneyDialogOpen(true);
  };

  const handleJourneyUpdated = () => { // Callback for when a journey is updated in the dialog
    fetchJourneys(); // Re-fetch journeys to update the list
    fetchAllJourneysForContext(); // Also update the context's journey list
  };

  const handleDeleteJourney = async (journeyId: string, journeyName: string) => { // New function to delete journey
    if (!token || !currentUser?.isAdmin) {
      showError(t('common.authRequiredNotAuthorizedDeleteJourneys')); // Translated error
      return;
    }

    setIsDeletingJourney(true);
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journeyId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToDeleteJourney')); // Translated error
      }

      showSuccess(t('common.journeyDeletedSuccessfully', { journeyName })); // Translated success
      setJourneys((prev) => prev.filter((journey) => journey.id !== journeyId));
      fetchAllJourneysForContext(); // <--- Call to update the context's journey list
    } catch (error) {
      console.error('Error deleting journey:', error);
      showError((error as Error).message || t('common.failedToDeleteJourney')); // Translated error
    } finally {
      setIsDeletingJourney(false);
    }
  };

  if (!currentUser?.isAdmin) {
    return null; // Should be redirected by useEffect, but a fallback
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      {/* Same window pattern as ManageAccountDialog / ManageJourneyDialog:
          fullscreen page on mobile (appbar: ✕ | title), centered dialog on
          desktop (built-in ✕). md: (768px) matches useIsMobile. */}
      <DialogContent className="flex h-[100dvh] max-h-none w-full max-w-none translate-x-[-50%] translate-y-[-50%] flex-col rounded-none border-0 p-0 gap-0 overflow-hidden md:max-w-[900px] md:h-auto md:max-h-[90vh] md:rounded-lg md:border md:p-6 md:gap-4 [&>button]:hidden md:[&>button]:flex">
        {isMobile ? (
          <div className="flex flex-none items-center gap-2 border-b px-3 py-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label={t('common.close')}
            >
              <X className="h-5 w-5" />
            </Button>
            <h2 className="truncate text-base font-bold">{t('adminPage.adminDashboard')}</h2>
          </div>
        ) : (
          <DialogHeader>
            <DialogTitle>
              {t('adminPage.adminDashboard')}{' '}
              <span className="align-middle text-sm font-normal text-muted-foreground">
                v{import.meta.env.VITE_APP_VERSION || 'dev'}
              </span>
            </DialogTitle>
          </DialogHeader>
        )}
        <div className="flex-grow overflow-y-auto p-4 md:p-6">

      {/* Manage Users Section */}
      <Card className="mb-8">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-2xl font-bold">{t('adminPage.manageUsers')}</CardTitle>
          <Button onClick={() => setIsCreateUserDialogOpen(true)} className="hover:ring-2 hover:ring-ring">
            <Plus className="h-4 w-4" />
            {!isMobile && <span className="ml-2">{t('adminPage.createNewUser')}</span>}
            {isMobile && <span className="sr-only">{t('adminPage.createNewUser')}</span>}
          </Button>
        </CardHeader>
        <CardContent>
          {loadingUsers ? (
            <div className="flex justify-center items-center h-48">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="ml-2 text-muted-foreground">{t('adminPage.loadingUsers')}</p>
            </div>
          ) : (
            <>
              {/* Mobile: card list instead of the table (md: matches useIsMobile). */}
              <div className="space-y-2 md:hidden">
                {users.map((user) => (
                  <div key={user.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar className="h-9 w-9 flex-none">
                        {user.profile_image_url ? (
                          <AvatarImage src={user.profile_image_url} alt={user.name || user.username} />
                        ) : (
                          <AvatarFallback className="bg-primary text-primary-foreground">
                            {getAvatarInitials(user.name, user.username)}
                          </AvatarFallback>
                        )}
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{user.name || user.username}</p>
                        {user.name && <p className="truncate text-xs text-muted-foreground">@{user.username}</p>}
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          {format(new Date(user.created_at!), 'PPP', { locale: currentLocale })}
                          {user.isAdmin && (
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                              {t('adminPage.admin')}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-none space-x-2">
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => openResetPasswordDialog(user)}
                        disabled={isDeletingUser}
                        className="hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit"
                      >
                        <KeyRound className="h-4 w-4" />
                        <span className="sr-only">{t('adminPage.resetPassword')}</span>
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="destructive"
                            size="icon"
                            disabled={user.id === currentUser?.id || isDeletingUser}
                            className="hover:ring-2 hover:ring-ring"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span className="sr-only">{t('adminPage.deleteUser')}</span>
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>{t('adminPage.areYouSure')}</AlertDialogTitle>
                            <AlertDialogDescription dangerouslySetInnerHTML={{ __html: t('adminPage.deleteUserDescription', { username: user.username }) }} />
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDeleteUser(user.id, user.username)}>
                              {t('adminPage.continue')}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('adminPage.user')}</TableHead>
                    <TableHead>{t('adminPage.admin')}</TableHead>
                    <TableHead>{t('adminPage.createdAt')}</TableHead>
                    <TableHead className="text-right">{t('adminPage.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center">
                          <Avatar className="h-9 w-9 mr-3">
                            {user.profile_image_url ? (
                              <AvatarImage src={user.profile_image_url} alt={user.name || user.username} />
                            ) : (
                              <AvatarFallback className="bg-primary text-primary-foreground">
                                {getAvatarInitials(user.name, user.username)}
                              </AvatarFallback>
                            )}
                          </Avatar>
                          <div>
                            <p className="font-medium">{user.name || user.username}</p>
                            {user.name && <p className="text-sm text-muted-foreground">@{user.username}</p>}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{user.isAdmin ? t('common.yes') : t('common.no')}</TableCell>
                      <TableCell>{format(new Date(user.created_at!), 'PPP', { locale: currentLocale })}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end space-x-2">
                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => openResetPasswordDialog(user)}
                            disabled={isDeletingUser}
                            className="hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit"
                          >
                            <KeyRound className="h-4 w-4" />
                            <span className="sr-only">{t('adminPage.resetPassword')}</span>
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="destructive"
                                size="icon"
                                disabled={user.id === currentUser?.id || isDeletingUser}
                                className="hover:ring-2 hover:ring-ring"
                              >
                                <Trash2 className="h-4 w-4" />
                                <span className="sr-only">{t('adminPage.deleteUser')}</span>
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>{t('adminPage.areYouSure')}</AlertDialogTitle>
                                <AlertDialogDescription dangerouslySetInnerHTML={{ __html: t('adminPage.deleteUserDescription', { username: user.username }) }} />
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDeleteUser(user.id, user.username)}>
                                  {t('adminPage.continue')}
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Manage Journeys Section */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-2xl font-bold">{t('adminPage.manageJourneys')}</CardTitle>
        </CardHeader>
        <CardContent>
          {loadingJourneys ? (
            <div className="flex justify-center items-center h-48">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="ml-2 text-muted-foreground">{t('adminPage.loadingJourneys')}</p>
            </div>
          ) : (
            <>
              {/* Mobile: card list instead of the table. */}
              <div className="space-y-2 md:hidden">
                {journeys.map((journey) => (
                  <div key={journey.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar className="h-9 w-9 flex-none">
                        {journey.owner_profile_image_url ? (
                          <AvatarImage src={journey.owner_profile_image_url} alt={journey.owner_name || journey.owner_username} />
                        ) : (
                          <AvatarFallback className="bg-muted text-muted-foreground">
                            {getAvatarInitials(journey.owner_name, journey.owner_username)}
                          </AvatarFallback>
                        )}
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{journey.name}</p>
                        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                          {journey.is_public ? <Globe className="h-3 w-3 text-primary" /> : <Globe className="h-3 w-3 text-muted-foreground/60" />}
                          {journey.owner_name || journey.owner_username}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{format(new Date(journey.created_at), 'PPP', { locale: currentLocale })}</p>
                      </div>
                    </div>
                    <div className="flex flex-none space-x-2">
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => openManageJourneyDialog(journey)}
                        disabled={isDeletingJourney}
                        className="hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit"
                      >
                        <Wrench className="h-4 w-4" />
                        <span className="sr-only">{t('adminPage.manageJourney')}</span>
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="destructive"
                            size="icon"
                            disabled={isDeletingJourney}
                            className="hover:ring-2 hover:ring-ring"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span className="sr-only">{t('adminPage.deleteJourney')}</span>
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>{t('adminPage.areYouSure')}</AlertDialogTitle>
                            <AlertDialogDescription dangerouslySetInnerHTML={{ __html: t('adminPage.deleteJourneyDescription', { journeyName: journey.name }) }} />
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDeleteJourney(journey.id, journey.name)}>
                              {t('adminPage.continue')}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('adminPage.journeyName')}</TableHead>
                    <TableHead>{t('adminPage.owner')}</TableHead>
                    <TableHead>{t('adminPage.public')}</TableHead>
                    <TableHead>{t('adminPage.createdAt')}</TableHead>
                    <TableHead className="text-right">{t('adminPage.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {journeys.map((journey) => (
                    <TableRow key={journey.id}>
                      <TableCell className="font-medium">{journey.name}</TableCell>
                      <TableCell>
                        <div className="flex items-center">
                          <Avatar className="h-7 w-7 mr-2">
                            {journey.owner_profile_image_url ? (
                              <AvatarImage src={journey.owner_profile_image_url} alt={journey.owner_name || journey.owner_username} />
                            ) : (
                              <AvatarFallback className="bg-muted text-muted-foreground text-xs">
                                {getAvatarInitials(journey.owner_name, journey.owner_username)}
                              </AvatarFallback>
                            )}
                          </Avatar>
                          <span>{journey.owner_name || journey.owner_username}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        {journey.is_public ? <Globe className="h-4 w-4 text-primary" /> : <Globe className="h-4 w-4 text-muted-foreground/60" />}
                      </TableCell>
                      <TableCell>{format(new Date(journey.created_at), 'PPP', { locale: currentLocale })}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end space-x-2">
                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => openManageJourneyDialog(journey)}
                            disabled={isDeletingJourney}
                            className="hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit"
                          >
                            <Wrench className="h-4 w-4" />
                            <span className="sr-only">{t('adminPage.manageJourney')}</span>
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="destructive"
                                size="icon"
                                disabled={isDeletingJourney}
                                className="hover:ring-2 hover:ring-ring"
                              >
                                <Trash2 className="h-4 w-4" />
                                <span className="sr-only">{t('adminPage.deleteJourney')}</span>
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>{t('adminPage.areYouSure')}</AlertDialogTitle>
                                <AlertDialogDescription dangerouslySetInnerHTML={{ __html: t('adminPage.deleteJourneyDescription', { journeyName: journey.name }) }} />
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDeleteJourney(journey.id, journey.name)}>
                                  {t('adminPage.continue')}
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Map tiles settings */}
      <Card className="mt-8">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="flex items-center gap-2 text-2xl font-bold">
            <Map className="h-6 w-6 text-primary" />
            {t('adminPage.mapTiles')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loadingMapTiles ? (
            <div className="flex justify-center items-center h-24">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : (
            <div className="space-y-4 max-w-2xl">
              <p className="text-sm text-muted-foreground">{t('adminPage.mapTilesHelp')}</p>
              <div className="space-y-2">
                <Label htmlFor="map-tiles-light">{t('adminPage.mapTilesLight')}</Label>
                <Input
                  id="map-tiles-light"
                  value={mapTiles.light}
                  onChange={(e) => setMapTiles((prev) => ({ ...prev, light: e.target.value }))}
                  placeholder="https://api.maptiler.com/maps/positron/{z}/{x}/{y}.png?key=…"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="map-tiles-dark">{t('adminPage.mapTilesDark')}</Label>
                <Input
                  id="map-tiles-dark"
                  value={mapTiles.dark}
                  onChange={(e) => setMapTiles((prev) => ({ ...prev, dark: e.target.value }))}
                  placeholder="https://api.maptiler.com/maps/darkmatter/{z}/{x}/{y}.png?key=…"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <Button onClick={handleSaveMapTiles} disabled={isSavingMapTiles} className="hover:ring-2 hover:ring-ring">
                {isSavingMapTiles && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('adminPage.saveMapTiles')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <CreateUserDialog
        isOpen={isCreateUserDialogOpen}
        onClose={() => setIsCreateUserDialogOpen(false)}
        onUserCreated={handleUserCreated}
      />

      {userToResetPassword && (
        <ResetPasswordDialog
          isOpen={isResetPasswordDialogOpen}
          onClose={() => {
            setIsResetPasswordDialogOpen(false);
            setUserToResetPassword(null);
          }}
          userId={userToResetPassword.id}
          username={userToResetPassword.username}
        />
      )}

      {journeyToManage && (
        <ManageJourneyDialog
          isOpen={isManageJourneyDialogOpen}
          onClose={() => {
            setIsManageJourneyDialogOpen(false);
            setJourneyToManage(null);
          }}
          journey={journeyToManage}
          onJourneyUpdated={handleJourneyUpdated}
        />
      )}
      </div>
      </DialogContent>
    </Dialog>
  );
};

export default AdminPage;