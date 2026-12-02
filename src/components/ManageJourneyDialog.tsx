"use client";

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Plus, Save, Trash2, Search, Link as LinkIcon, Copy, Eye, PlusCircle, Pencil, Globe, Lock, Unlock, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { showError, showSuccess } from '@/utils/toast';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getAvatarInitials } from "@/lib/utils";
import { API_BASE_URL } from '@/config/api';
import { Journey, JourneyCollaborator, User } from '@/types';
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "@/components/ui/command";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useIsMobile } from '@/hooks/use-mobile';
import { COLOR_SCHEMES } from '@/contexts/ColorSchemeContext';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const SCHEME_SWATCH_COLORS: Record<string, string> = {
  vanilla: 'hsl(222 47% 11%)',
  red: 'hsl(347 70% 50%)',
  green: 'hsl(150 45% 40%)',
  blue: 'hsl(210 60% 45%)',
  black: 'hsl(220 10% 25%)',
  white: 'hsl(40 8% 30%)',
  orange: 'hsl(25 70% 50%)',
  purple: 'hsl(270 55% 50%)',
  brown: 'hsl(35 35% 38%)',
  teal: 'hsl(175 50% 38%)',
};

interface ManageJourneyDialogProps {
  isOpen: boolean;
  onClose: () => void;
  journey: Journey;
  onJourneyUpdated: () => void;
}

// Mobile permission chip (mockup A): labeled, thumb-friendly toggle — replaces
// the icon-only ToggleGroup whose tooltips don't exist on touch devices.
const PermissionChip: React.FC<{
  active: boolean;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}> = ({ active, label, disabled, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    aria-pressed={active}
    className={cn(
      "rounded-full border px-2.5 py-1 text-xs font-bold disabled:opacity-50",
      active
        ? "border-primary/40 bg-primary/10 text-primary"
        : "border-destructive/30 bg-destructive/10 text-destructive"
    )}
  >
    {label}
  </button>
);

const ManageJourneyDialog: React.FC<ManageJourneyDialogProps> = ({
  isOpen,
  onClose,
  journey,
  onJourneyUpdated,
}) => {
  const { t } = useTranslation();
  const { token, user: currentUser } = useAuth();
  const isMobile = useIsMobile();
  const [journeyName, setJourneyName] = useState<string>(journey.name);
  const [isRenaming, setIsRenaming] = useState<boolean>(false);

  const [isPublic, setIsPublic] = useState<boolean>(journey.is_public);
  const [publicLinkId, setPublicLinkId] = useState<string | undefined>(journey.public_link_id);
  const [hasPassphrase, setHasPassphrase] = useState<boolean>(journey.has_passphrase || false);
  const [passphrase, setPassphrase] = useState<string>('');
  const [isUpdatingPublicStatus, setIsUpdatingPublicStatus] = useState<boolean>(false);
  const [isSettingPassphrase, setIsSettingPassphrase] = useState<boolean>(false);
  const [isClearPassphraseConfirmOpen, setIsClearPassphraseConfirmOpen] = useState<boolean>(false);

  const [collaborators, setCollaborators] = useState<JourneyCollaborator[]>([]);
  const [loadingCollaborators, setLoadingCollaborators] = useState<boolean>(true);
  const [isUpdatingCollaborator, setIsUpdatingCollaborator] = useState<boolean>(false);

  const [searchUsername, setSearchUsername] = useState<string>('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [loadingSearch, setLoadingSearch] = useState<boolean>(false);
  const [selectedUserToAdd, setSelectedUserToAdd] = useState<User | null>(null);
  const [isAddingCollaborator, setIsAddingCollaborator] = useState<boolean>(false);
  const [isDeletingJourney, setIsDeletingJourney] = useState<boolean>(false);
  const [journeyColorScheme, setJourneyColorScheme] = useState<string | null>(journey.color_scheme ?? null);
  const [isUpdatingColorScheme, setIsUpdatingColorScheme] = useState<boolean>(false);

  const debounceTimeoutRef = useRef<number | null>(null);

  const fetchCollaborators = useCallback(async () => {
    if (!token || !journey?.id) return;
    setLoadingCollaborators(true);
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journey.id}/collaborators`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        if (response.status === 403 || response.status === 401) {
          setCollaborators([]);
          return;
        }
        throw new Error(t('common.failedToFetchJourneyCollaborators'));
      }
      const data: JourneyCollaborator[] = await response.json();
      setCollaborators(data);
    } catch (error) {
      console.error('Error fetching journey collaborators:', error);
      showError(t('common.failedToLoadJourneyCollaborators'));
    } finally {
      setLoadingCollaborators(false);
    }
  }, [token, journey, t]);

  const searchUsers = useCallback(async (query: string) => {
    if (!query.trim() || query.trim().length < 2 || !token) {
      setSearchResults([]);
      return;
    }
    setLoadingSearch(true);
    try {
      const response = await fetch(`${API_BASE_URL}/users/search?query=${encodeURIComponent(query.trim())}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        throw new Error(t('common.failedToSearchUsers'));
      }
      const data: User[] = await response.json();
      const filteredData = data.filter(u =>
        !collaborators.some(collab => collab.user_id === u.id) && u.id !== journey.user_id
      );
      setSearchResults(filteredData);
    } catch (error) {
      console.error('Error searching users:', error);
      showError(t('common.failedToSearchForUsers'));
      setSearchResults([]);
    } finally {
      setLoadingSearch(false);
    }
  }, [token, collaborators, journey.user_id, t]);

  useEffect(() => {
    if (isOpen && journey) {
      setJourneyName(journey.name);
      setIsPublic(journey.is_public);
      setPublicLinkId(journey.public_link_id);
      setHasPassphrase(journey.has_passphrase || false);
      setPassphrase('');
      fetchCollaborators();
      setSearchUsername('');
      setSearchResults([]);
      setSelectedUserToAdd(null);
      setIsClearPassphraseConfirmOpen(false);
      setJourneyColorScheme(journey.color_scheme ?? null);
    }
  }, [isOpen, journey, fetchCollaborators]);

  useEffect(() => {
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }
    debounceTimeoutRef.current = window.setTimeout(() => {
      searchUsers(searchUsername);
    }, 300);

    return () => {
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }
    };
  }, [searchUsername, searchUsers]);

  const handleRenameJourney = async () => {
    if (!journeyName.trim()) {
      showError(t('common.journeyNameCannotBeEmpty'));
      return;
    }
    if (!token || !currentUser) {
      showError(t('common.authRequiredUpdateJourney'));
      return;
    }

    const canEditJourneyName = currentUser.id === journey.user_id || currentUser.isAdmin;
    if (!canEditJourneyName) {
      showError(t('common.noPermissionEditJourney'));
      return;
    }

    setIsRenaming(true);
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journey.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ name: journeyName.trim() }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToUpdateJourney'));
      }

      showSuccess(t('common.journeyRenamedSuccessfully', { journeyName }));
      onJourneyUpdated();
    } catch (error) {
      console.error('Error renaming journey:', error);
      showError((error as Error).message || t('common.failedToRenameJourney'));
    } finally {
      setIsRenaming(false);
    }
  };

  const handleTogglePublicStatus = async (checked: boolean) => {
    if (!token || !currentUser) {
      showError(t('common.authRequiredUpdateJourney'));
      return;
    }

    const canManageJourney = currentUser.id === journey.user_id || currentUser.isAdmin;
    if (!canManageJourney) {
      showError(t('common.noPermissionChangePublicStatus'));
      return;
    }

    setIsUpdatingPublicStatus(true);
    try {
      const endpoint = checked ? `${API_BASE_URL}/journeys/${journey.id}/publish` : `${API_BASE_URL}/journeys/${journey.id}/unpublish`;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: checked
          ? { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` }
          : { 'Authorization': `Bearer ${token}` },
        body: checked ? JSON.stringify({}) : undefined,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToUpdatePublicStatus'));
      }

      const updatedJourney: Journey = await response.json();
      setIsPublic(updatedJourney.is_public);
      setPublicLinkId(updatedJourney.public_link_id);
      setHasPassphrase(updatedJourney.has_passphrase || false);
      showSuccess(t('common.journeyPublicStatusUpdated', { status: updatedJourney.is_public ? t('common.public') : t('common.private') }));
      onJourneyUpdated();
    } catch (error) {
      console.error('Error updating public status:', error);
      showError((error as Error).message || t('common.failedToUpdatePublicStatus'));
    } finally {
      setIsUpdatingPublicStatus(false);
    }
  };

  const handleSetPassphrase = async () => {
    if (!passphrase.trim()) {
      showError(t('common.passphraseCannotBeEmpty'));
      return;
    }
    if (passphrase.trim().length < 6) {
      showError(t('common.passphraseMinLength'));
      return;
    }
    if (!token || !currentUser) {
      showError(t('common.authRequiredUpdateJourney'));
      return;
    }

    const canManageJourney = currentUser.id === journey.user_id || currentUser.isAdmin;
    if (!canManageJourney) {
      showError(t('common.noPermissionChangePassphrase'));
      return;
    }

    setIsSettingPassphrase(true);
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journey.id}/set-passphrase`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ passphrase: passphrase.trim() }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToUpdatePassphrase'));
      }

      const updatedJourney: Journey = await response.json();
      setHasPassphrase(updatedJourney.has_passphrase || false);
      setPassphrase('');
      showSuccess(t('common.passphraseSetSuccessfully'));
      onJourneyUpdated();
    } catch (error) {
      console.error('Error setting passphrase:', error);
      showError((error as Error).message || t('common.failedToUpdatePassphrase'));
    } finally {
      setIsSettingPassphrase(false);
    }
  };

  const handleClearPassphrase = async () => {
    if (!token || !currentUser) {
      showError(t('common.authRequiredUpdateJourney'));
      return;
    }

    const canManageJourney = currentUser.id === journey.user_id || currentUser.isAdmin;
    if (!canManageJourney) {
      showError(t('common.noPermissionChangePassphrase'));
      return;
    }

    setIsSettingPassphrase(true);
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journey.id}/clear-passphrase`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToUpdatePassphrase'));
      }

      const updatedJourney: Journey = await response.json();
      setHasPassphrase(updatedJourney.has_passphrase || false);
      setPassphrase('');
      showSuccess(t('common.passphraseClearedSuccessfully'));
      onJourneyUpdated();
    } catch (error) {
      console.error('Error clearing passphrase:', error);
      showError((error as Error).message || t('common.failedToUpdatePassphrase'));
    } finally {
      setIsSettingPassphrase(false);
    }
  };

  const handleCopyPublicLink = () => {
    if (publicLinkId) {
      const publicUrl = `${window.location.origin}/public-journey/${publicLinkId}`;
      navigator.clipboard.writeText(publicUrl)
        .then(() => showSuccess(t('common.shareLinkCopied')))
        .catch((err) => {
          console.error('Failed to copy:', err);
          showError(t('common.failedToCopyLink'));
        });
    }
  };

  const handleAddCollaborator = async () => {
    if (!selectedUserToAdd || !token) {
      showError(t('common.selectUserToAddCollaborator'));
      return;
    }

    const canManageJourney = currentUser?.id === journey.user_id || currentUser?.isAdmin;
    if (!canManageJourney) {
      showError(t('common.noPermissionAddCollaborators'));
      return;
    }

    setIsAddingCollaborator(true);
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journey.id}/collaborators`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          username: selectedUserToAdd.username,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToAddCollaborator'));
      }

      showSuccess(t('common.collaboratorAddedSuccessfully', { username: selectedUserToAdd.username }));
      fetchCollaborators();
      onJourneyUpdated();
      setSearchUsername('');
      setSearchResults([]);
      setSelectedUserToAdd(null);
    } catch (error) {
      console.error('Error adding collaborator:', error);
      showError((error as Error).message || t('common.failedToAddCollaborator'));
    } finally {
      setIsAddingCollaborator(false);
    }
  };

  const handleUpdateCollaboratorPermissions = async (
    userId: string,
    permissions: { can_read_posts: boolean; can_publish_posts: boolean; can_modify_post: boolean; can_delete_posts: boolean }
  ) => {
    if (!token) return;

    const canManageJourney = currentUser?.id === journey.user_id || currentUser?.isAdmin;
    if (!canManageJourney) {
      showError(t('common.noPermissionUpdateCollaboratorPermissions'));
      return;
    }

    setIsUpdatingCollaborator(true);
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journey.id}/collaborators/${userId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          can_publish_posts: permissions.can_publish_posts,
          can_modify_post: permissions.can_modify_post,
          can_delete_posts: permissions.can_delete_posts,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToUpdateCollaboratorPermissions'));
      }

      showSuccess(t('common.permissionsUpdatedSuccessfully'));
      fetchCollaborators();
      onJourneyUpdated();
    } catch (error) {
      console.error('Error updating collaborator permissions:', error);
      showError((error as Error).message || t('common.failedToUpdateCollaboratorPermissions'));
    } finally {
      setIsUpdatingCollaborator(false);
    }
  };

  const handleRemoveCollaborator = async (userId: string, username: string) => {
    if (!token) return;

    const canManageJourney = currentUser?.id === journey.user_id || currentUser?.isAdmin;
    if (!canManageJourney) {
      showError(t('common.noPermissionRemoveCollaborators'));
      return;
    }

    setIsUpdatingCollaborator(true);
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journey.id}/collaborators/${userId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToRemoveCollaborator'));
      }

      showSuccess(t('common.collaboratorRemovedSuccessfully', { username }));
      fetchCollaborators();
      onJourneyUpdated();
    } catch (error) {
      console.error('Error removing collaborator:', error);
      showError((error as Error).message || t('common.failedToRemoveCollaborator'));
    } finally {
      setIsUpdatingCollaborator(false);
    }
  };

  const applyColorSchemeClass = (scheme: string | null) => {
    const html = document.documentElement;
    COLOR_SCHEMES.forEach(s => html.classList.remove(`theme-${s}`));
    if (scheme && scheme !== 'vanilla') {
      html.classList.add(`theme-${scheme}`);
    }
  };

  const handleJourneyColorSchemeChange = async (value: string) => {
    const scheme = value === '__null__' ? null : value;
    setJourneyColorScheme(scheme);
    // Instant preview
    applyColorSchemeClass(scheme);

    if (!token || !currentUser) return;

    const canManage = currentUser.id === journey.user_id || currentUser.isAdmin;
    if (!canManage) return;

    setIsUpdatingColorScheme(true);
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journey.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ color_scheme: scheme }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToUpdateJourney'));
      }

      onJourneyUpdated();
    } catch (error) {
      console.error('Error updating journey color scheme:', error);
      showError((error as Error).message || t('common.failedToUpdateJourney'));
      // Revert
      setJourneyColorScheme(journey.color_scheme ?? null);
      applyColorSchemeClass(journey.color_scheme ?? null);
    } finally {
      setIsUpdatingColorScheme(false);
    }
  };

  const handleDeleteJourney = async () => {
    if (!token || !currentUser) {
      showError(t('common.authRequiredDeleteJourney'));
      return;
    }

    const isOwner = currentUser.id === journey.user_id;
    const isAdmin = currentUser.isAdmin;

    if (!isOwner && !isAdmin) {
      showError(t('common.noPermissionDeleteJourney'));
      return;
    }

    setIsDeletingJourney(true);
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journey.id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToDeleteJourney'));
      }

      showSuccess(t('common.journeyDeletedSuccessfully', { journeyName: journey.name }));
      onJourneyUpdated();
      onClose();
    } catch (error) {
      console.error('Error deleting journey:', error);
      showError((error as Error).message || t('common.failedToDeleteJourney'));
    } finally {
      setIsDeletingJourney(false);
    }
  };

  const canManageJourney = currentUser?.id === journey.user_id || currentUser?.isAdmin;
  const canEditJourneyName = canManageJourney;
  const canDeleteThisJourney = currentUser?.id === journey.user_id || currentUser?.isAdmin;


  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      {/* Mobile: fullscreen settings page (mockup A, docs/mockups/mobile-manage-journey.html);
          md: (768px) matches useIsMobile. Desktop keeps the centered dialog. */}
      <DialogContent className="flex h-[100dvh] max-h-none w-full max-w-none translate-x-[-50%] translate-y-[-50%] flex-col rounded-none border-0 p-0 gap-0 overflow-hidden md:max-w-[700px] md:h-auto md:max-h-[90vh] md:rounded-lg md:border md:p-6 md:gap-4 [&>button]:hidden md:[&>button]:flex">
        {isMobile ? (
          <div className="flex flex-none items-center gap-2 border-b px-3 py-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label={t('manageJourneyDialog.close')}
              disabled={isRenaming || isAddingCollaborator || isUpdatingCollaborator || isDeletingJourney || isUpdatingPublicStatus || isSettingPassphrase}
            >
              <X className="h-5 w-5" />
            </Button>
            <h2 className="truncate text-base font-bold">{journey?.name}</h2>
          </div>
        ) : (
          <DialogHeader>
            <DialogTitle>{t('manageJourneyDialog.manageJourney', { journeyName: journey?.name })}</DialogTitle>
            <DialogDescription>
              {t('manageJourneyDialog.updateDetailsCollaborators')}
            </DialogDescription>
          </DialogHeader>
        )}
        <div className="flex-grow overflow-y-auto p-4 space-y-4">
          {/* Journey Owner */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-xl">{t('manageJourneyDialog.journeyOwner')}</CardTitle>
            </CardHeader>
            <CardContent>
            <div className="flex items-center space-x-3 mb-4">
              <Avatar className="h-10 w-10">
                {journey.owner_profile_image_url ? (
                  <AvatarImage src={journey.owner_profile_image_url} alt={journey.owner_name || journey.owner_username} />
                ) : (
                  <AvatarFallback className="bg-primary text-primary-foreground">
                    {getAvatarInitials(journey.owner_name, journey.owner_username)}
                  </AvatarFallback>
                )}
              </Avatar>
              <div>
                <p className="font-medium">{journey.owner_name || journey.owner_username}</p>
                {journey.owner_name && <p className="text-sm text-muted-foreground">@{journey.owner_username}</p>}
              </div>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              {t('manageJourneyDialog.ownerFullAccess')}
            </p>

            {/* Journey Name input + save on the same line */}
            <div className="mb-4 flex flex-col gap-1.5 md:grid md:grid-cols-4 md:items-center md:gap-4">
              <Label htmlFor="journey-name" className="md:text-right">
                {t('manageJourneyDialog.journeyName')}
              </Label>
              <div className="flex items-center gap-2 md:col-span-3">
                <Input
                  id="journey-name"
                  value={journeyName}
                  onChange={(e) => setJourneyName(e.target.value)}
                  placeholder={t('createJourneyDialog.mySummerTrip')}
                  disabled={isRenaming || !canEditJourneyName}
                  className="flex-grow"
                />
                <Button
                  size="icon"
                  onClick={handleRenameJourney}
                  disabled={!journeyName.trim() || isRenaming || !canEditJourneyName}
                  aria-label={t('manageJourneyDialog.saveJourneyName')}
                  title={t('manageJourneyDialog.saveJourneyName')}
                  className="flex-none hover:ring-2 hover:ring-ring"
                >
                  {isRenaming ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>

            {/* Color Scheme Section */}
            {canManageJourney && (
              <div className="mt-4 flex flex-col gap-1.5 md:grid md:grid-cols-4 md:items-center md:gap-4">
                <Label htmlFor="journey-color-scheme" className="md:text-right">
                  {t('colorScheme.label')}
                </Label>
                <Select
                  value={journeyColorScheme ?? '__null__'}
                  onValueChange={handleJourneyColorSchemeChange}
                  disabled={isUpdatingColorScheme}
                >
                  <SelectTrigger id="journey-color-scheme" className="md:col-span-3">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__null__">{t('colorScheme.useMyPreference')}</SelectItem>
                    {COLOR_SCHEMES.map((scheme) => (
                      <SelectItem key={scheme} value={scheme}>
                        <span className="flex items-center gap-2">
                          <span
                            className="inline-block h-3 w-3 rounded-full border border-border"
                            style={{ backgroundColor: SCHEME_SWATCH_COLORS[scheme] }}
                          />
                          {t(`colorScheme.${scheme}`)}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            </CardContent>
          </Card>

          {/* Public Sharing Section */}
          {canManageJourney && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-xl">{t('manageJourneyDialog.publicSharing')}</CardTitle>
              </CardHeader>
              <CardContent>
              <div className="flex items-center justify-between space-x-2 mb-4">
                <div className="flex items-center space-x-2">
                  <Globe className="h-5 w-5 text-muted-foreground" />
                  <Label htmlFor="public-toggle">{t('manageJourneyDialog.makeJourneyPublic')}</Label>
                </div>
                <Switch
                  id="public-toggle"
                  checked={isPublic}
                  onCheckedChange={handleTogglePublicStatus}
                  disabled={isUpdatingPublicStatus || isRenaming || isAddingCollaborator || isUpdatingCollaborator || isSettingPassphrase}
                />
              </div>

              {isPublic && publicLinkId && (
                <div className="space-y-2 mb-4">
                  <Label>{t('manageJourneyDialog.publicLink')}</Label>
                  <div className="flex items-center space-x-2">
                    <Input
                      value={`${window.location.origin}/public-journey/${publicLinkId}`}
                      readOnly
                      className="flex-grow"
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={handleCopyPublicLink}
                      disabled={isUpdatingPublicStatus}
                      className="hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit"
                    >
                      <Copy className="h-4 w-4" />
                      <span className="sr-only">{t('common.copy')}</span>
                    </Button>
                  </div>
                </div>
              )}
              {isPublic && !publicLinkId && (
                <p className="text-sm text-muted-foreground mt-2">{t('manageJourneyDialog.publicLinkGenerating')}</p>
              )}

              {isPublic && (
                <div className="space-y-2 mt-4">
                  <Label htmlFor="passphrase-toggle" className="flex items-center justify-between space-x-2">
                    <div className="flex items-center space-x-2">
                      {hasPassphrase ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                      <span>{t('manageJourneyDialog.passphraseProtection')}</span>
                    </div>
                    <Switch
                      id="passphrase-toggle"
                      checked={hasPassphrase}
                      onCheckedChange={(checked) => {
                        if (!checked) {
                          setIsClearPassphraseConfirmOpen(true);
                        } else {
                          setHasPassphrase(true);
                        }
                      }}
                      disabled={isSettingPassphrase || isUpdatingPublicStatus || isRenaming || isAddingCollaborator || isUpdatingCollaborator}
                    />
                  </Label>
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center space-x-2">
                      <Input
                        id="passphrase-input"
                        type="password"
                        value={passphrase}
                        onChange={(e) => setPassphrase(e.target.value)}
                        placeholder={hasPassphrase ? t('manageJourneyDialog.enterNewPassphrase') : t('manageJourneyDialog.setPassphraseOptional')}
                        className="flex-grow"
                        disabled={isSettingPassphrase || isUpdatingPublicStatus || isRenaming || isAddingCollaborator || isUpdatingCollaborator || !hasPassphrase}
                      />
                      <Button
                        onClick={handleSetPassphrase}
                        disabled={!passphrase.trim() || passphrase.trim().length < 6 || isSettingPassphrase || isUpdatingPublicStatus || isRenaming || isAddingCollaborator || isUpdatingCollaborator || !hasPassphrase}
                        className="hover:ring-2 hover:ring-ring"
                      >
                        {isSettingPassphrase ? (
                          <>
                            <Loader2 className={cn("h-4 w-4", !isMobile && "mr-2")} />
                            {isMobile ? null : t('manageJourneyDialog.settingPassphrase')}
                          </>
                        ) : (
                          <>
                            <Lock className={cn("h-4 w-4", !isMobile && "mr-2")} />
                            {isMobile ? null : (hasPassphrase ? t('manageJourneyDialog.updatePassphrase') : t('manageJourneyDialog.setPassphrase'))}
                          </>
                        )}
                      </Button>
                    </div>
                    {passphrase.trim().length > 0 && passphrase.trim().length < 6 && (
                      <p className="text-sm text-destructive mt-1">{t('common.passphraseMinLength')}</p>
                    )}
                  </div>
                </div>
              )}
              </CardContent>
            </Card>
          )}

          {/* Add Collaborator Section with Autocomplete */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-xl">{t('manageJourneyDialog.addNewCollaborator')}</CardTitle>
            </CardHeader>
            <CardContent>
            <Command className="rounded-lg border shadow-md mb-4">
              <CommandInput
                placeholder={t('manageJourneyDialog.searchUsernameToAdd')}
                value={searchUsername}
                onValueChange={setSearchUsername}
                disabled={isAddingCollaborator || isUpdatingCollaborator || !canManageJourney || isSettingPassphrase || isUpdatingPublicStatus}
              />
              <CommandList>
                {loadingSearch && <CommandEmpty>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> {t('common.searching')}
                </CommandEmpty>}
                {!loadingSearch && searchResults.length === 0 && searchUsername.length >= 2 && (
                  <CommandEmpty>{t('common.noUsersFound')}</CommandEmpty>
                )}
                <CommandGroup heading={t('common.users')}>
                  {searchResults.map((userResult) => (
                    <CommandItem
                      key={userResult.id}
                      value={userResult.username}
                      onSelect={() => {
                        setSelectedUserToAdd(userResult);
                        setSearchUsername(userResult.username);
                        setSearchResults([]);
                      }}
                      className="flex items-center justify-between"
                    >
                      <div className="flex items-center space-x-2">
                        <Avatar className="h-8 w-8">
                          {userResult.profile_image_url ? (
                            <AvatarImage src={userResult.profile_image_url} alt={userResult.name || userResult.username} />
                          ) : (
                            <AvatarFallback className="bg-muted text-muted-foreground text-xs">
                              {getAvatarInitials(userResult.name, userResult.username)}
                            </AvatarFallback>
                          )}
                        </Avatar>
                        <span>{userResult.name || userResult.username} (@{userResult.username})</span>
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>

            {selectedUserToAdd && (
              <div className="space-y-3">
                <p className="text-sm font-medium mb-2" dangerouslySetInnerHTML={{ __html: t('manageJourneyDialog.addingCollaborator', { username: selectedUserToAdd.name || selectedUserToAdd.username }) }} />
                <Button
                  onClick={handleAddCollaborator}
                  disabled={isAddingCollaborator || isUpdatingCollaborator || !canManageJourney || isSettingPassphrase || isUpdatingPublicStatus}
                  className="w-full hover:ring-2 hover:ring-ring"
                >
                  {isAddingCollaborator ? (
                    <>
                      <Loader2 className={cn("h-4 w-4", !isMobile && "mr-2")} />
                      {t('manageJourneyDialog.addingCollaborator')}
                    </>
                  ) : (
                    <>
                      {!isMobile && <Plus className="mr-2 h-4 w-4" />}
                      {t('manageJourneyDialog.addCollaborator')}
                    </>
                  )}
                </Button>
              </div>
            )}
            </CardContent>
          </Card>

          {/* Current Collaborators Section */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-xl">{t('manageJourneyDialog.currentCollaborators', { count: collaborators.length })}</CardTitle>
            </CardHeader>
            <CardContent>
            {loadingCollaborators ? (
              <div className="flex justify-center items-center h-24">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <p className="ml-2 text-muted-foreground">{t('common.loadingCollaborators')}</p>
              </div>
            ) : collaborators.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t('manageJourneyDialog.noCollaboratorsAdded')}</p>
            ) : (
              <div className="space-y-4">
                {collaborators.map((collab) => (
                  <div key={collab.user_id} className="border p-3 rounded-md">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center space-x-2 min-w-0">
                        <Avatar className="h-9 w-9">
                          {collab.profile_image_url ? (
                            <AvatarImage src={collab.profile_image_url} alt={collab.name || collab.username} />
                          ) : (
                            <AvatarFallback className="bg-muted text-muted-foreground text-sm">
                              {getAvatarInitials(collab.name, collab.username)}
                            </AvatarFallback>
                          )}
                        </Avatar>
                        <div className="flex-grow truncate">
                          <p className="font-medium truncate">{collab.name || collab.username}</p>
                          {collab.name && <p className="text-sm text-muted-foreground truncate">@{collab.username}</p>}
                        </div>
                      </div>
                      <div className="flex items-center space-x-1">
                        {!isMobile && (
                          <ToggleGroup
                            type="multiple"
                            value={[
                              collab.can_publish_posts ? 'publish' : '',
                              collab.can_modify_post ? 'modify' : '',
                              collab.can_delete_posts ? 'delete' : '',
                            ].filter(Boolean)}
                            onValueChange={(newValues: string[]) => {
                              handleUpdateCollaboratorPermissions(collab.user_id, {
                                ...collab,
                                can_read_posts: true,
                                can_publish_posts: newValues.includes('publish'),
                                can_modify_post: newValues.includes('modify'),
                                can_delete_posts: newValues.includes('delete'),
                              });
                            }}
                            className="flex space-x-1"
                            disabled={isUpdatingCollaborator || isAddingCollaborator || !canManageJourney || isSettingPassphrase || isUpdatingPublicStatus}
                          >
                            {/* Can publish posts */}
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <ToggleGroupItem
                                  value="publish"
                                  aria-label={t('manageJourneyDialog.allowCreatePosts')}
                                  className={cn(
                                    "h-7 w-7 p-0",
                                    collab.can_publish_posts
                                      ? "bg-primary/10 text-primary hover:bg-primary/20"
                                      : "bg-destructive/10 text-destructive hover:bg-destructive/20"
                                  )}
                                >
                                  <PlusCircle className="h-4 w-4" />
                                </ToggleGroupItem>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{t('manageJourneyDialog.allowCreatePosts')}</p>
                              </TooltipContent>
                            </Tooltip>

                            {/* Can modify posts */}
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <ToggleGroupItem
                                  value="modify"
                                  aria-label={t('manageJourneyDialog.allowEditPosts')}
                                  className={cn(
                                    "h-7 w-7 p-0",
                                    collab.can_modify_post
                                      ? "bg-primary/10 text-primary hover:bg-primary/20"
                                      : "bg-destructive/10 text-destructive hover:bg-destructive/20"
                                  )}
                                >
                                  <Pencil className="h-4 w-4" />
                                </ToggleGroupItem>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{t('manageJourneyDialog.allowEditPosts')}</p>
                              </TooltipContent>
                            </Tooltip>

                            {/* Can delete posts */}
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <ToggleGroupItem
                                  value="delete"
                                  aria-label={t('manageJourneyDialog.allowDeletePosts')}
                                  className={cn(
                                    "h-7 w-7 p-0",
                                    collab.can_delete_posts
                                      ? "bg-primary/10 text-primary hover:bg-primary/20"
                                      : "bg-destructive/10 text-destructive hover:bg-destructive/20"
                                  )}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </ToggleGroupItem>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{t('manageJourneyDialog.allowDeletePosts')}</p>
                              </TooltipContent>
                            </Tooltip>
                          </ToggleGroup>
                        )}
                        <Button
                          variant="destructive"
                          size="icon"
                          onClick={() => handleRemoveCollaborator(collab.user_id, collab.username)}
                          disabled={isUpdatingCollaborator || isAddingCollaborator || collab.user_id === currentUser?.id || !canManageJourney || isSettingPassphrase || isUpdatingPublicStatus}
                          className="h-7 w-7 hover:ring-2 hover:ring-ring"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    {isMobile && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <PermissionChip
                          active={collab.can_publish_posts}
                          label={t('manageJourneyDialog.permPublish')}
                          disabled={isUpdatingCollaborator || isAddingCollaborator || !canManageJourney || isSettingPassphrase || isUpdatingPublicStatus}
                          onClick={() => handleUpdateCollaboratorPermissions(collab.user_id, {
                            ...collab,
                            can_read_posts: true,
                            can_publish_posts: !collab.can_publish_posts,
                          })}
                        />
                        <PermissionChip
                          active={collab.can_modify_post}
                          label={t('manageJourneyDialog.permModify')}
                          disabled={isUpdatingCollaborator || isAddingCollaborator || !canManageJourney || isSettingPassphrase || isUpdatingPublicStatus}
                          onClick={() => handleUpdateCollaboratorPermissions(collab.user_id, {
                            ...collab,
                            can_read_posts: true,
                            can_modify_post: !collab.can_modify_post,
                          })}
                        />
                        <PermissionChip
                          active={collab.can_delete_posts}
                          label={t('manageJourneyDialog.permDelete')}
                          disabled={isUpdatingCollaborator || isAddingCollaborator || !canManageJourney || isSettingPassphrase || isUpdatingPublicStatus}
                          onClick={() => handleUpdateCollaboratorPermissions(collab.user_id, {
                            ...collab,
                            can_read_posts: true,
                            can_delete_posts: !collab.can_delete_posts,
                          })}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            </CardContent>
          </Card>
          {/* Mobile danger zone (mockup A): isolated red card at the bottom,
              desktop keeps the destructive button in the footer. */}
          {isMobile && canDeleteThisJourney && (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4">
              <h3 className="mb-1 text-sm font-bold text-destructive">{t('manageJourneyDialog.dangerZone')}</h3>
              <p className="mb-3 text-xs text-muted-foreground">{t('manageJourneyDialog.dangerZoneHint')}</p>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="destructive"
                    className="w-full"
                    disabled={isDeletingJourney || isRenaming || isAddingCollaborator || isUpdatingCollaborator || isUpdatingPublicStatus || isSettingPassphrase}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    {t('manageJourneyDialog.deleteJourney')}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t('adminPage.areYouSure')}</AlertDialogTitle>
                    <AlertDialogDescription dangerouslySetInnerHTML={{ __html: t('manageJourneyDialog.deleteJourneyDescription', { journeyName: journey.name }) }} />
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="w-full sm:w-auto">{t('common.cancel')}</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDeleteJourney} className="w-full sm:w-auto">
                      {t('adminPage.continue')}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </div>
        <DialogFooter className="hidden flex-wrap justify-end gap-2 pt-4 md:flex">
          {canDeleteThisJourney && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="destructive"
                  disabled={isDeletingJourney || isRenaming || isAddingCollaborator || isUpdatingCollaborator || isUpdatingPublicStatus || isSettingPassphrase}
                  className="w-full sm:w-auto hover:ring-2 hover:ring-ring"
                >
                  {!isMobile && <Trash2 className="mr-2 h-4 w-4" />}
                  {t('manageJourneyDialog.deleteJourney')}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t('adminPage.areYouSure')}</AlertDialogTitle>
                  <AlertDialogDescription dangerouslySetInnerHTML={{ __html: t('manageJourneyDialog.deleteJourneyDescription', { journeyName: journey.name }) }} />
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="w-full sm:w-auto">{t('common.cancel')}</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDeleteJourney} className="w-full sm:w-auto">
                    {t('adminPage.continue')}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
          <Button variant="outline" onClick={onClose} disabled={isRenaming || isAddingCollaborator || isUpdatingCollaborator || isDeletingJourney || isUpdatingPublicStatus || isSettingPassphrase} className="w-full sm:w-auto hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit">
            {t('manageJourneyDialog.close')}
          </Button>
        </DialogFooter>
      </DialogContent>

      {/* Confirmation Dialog for Clearing Passphrase */}
      <AlertDialog open={isClearPassphraseConfirmOpen} onOpenChange={setIsClearPassphraseConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('adminPage.areYouSure')}</AlertDialogTitle>
            <AlertDialogDescription>{t('manageJourneyDialog.clearPassphraseDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setIsClearPassphraseConfirmOpen(false)}>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              handleClearPassphrase();
              setIsClearPassphraseConfirmOpen(false);
            }}>
              {t('adminPage.continue')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
};

export default ManageJourneyDialog;