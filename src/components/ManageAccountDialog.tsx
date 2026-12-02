"use client";

import React, { useState, useEffect, useRef } from 'react';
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
import { Loader2, Save, X, XCircle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { showError, showSuccess } from '@/utils/toast';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAvatarInitials } from '@/lib/utils';
import { API_BASE_URL } from '@/config/api';
import { MAX_PROFILE_IMAGE_SIZE_BYTES, SUPPORTED_IMAGE_TYPES } from '@/config/constants';
import { User } from '@/types';
import { useIsMobile } from '@/hooks/use-mobile';
import { ThreeButtonThemeToggle } from '@/components/ThreeButtonThemeToggle';
import { COLOR_SCHEMES, type ColorScheme } from '@/contexts/ColorSchemeContext';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import ImageCropper from './ImageCropper'; // Import the new ImageCropper component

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

interface ManageAccountDialogProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
}

const ManageAccountDialog: React.FC<ManageAccountDialogProps> = ({ isOpen, onClose, currentUser }) => {
  const { t } = useTranslation();
  const { token, updateUser } = useAuth();
  const isMobile = useIsMobile();
  const [name, setName] = useState<string>(currentUser.name || '');
  const [surname, setSurname] = useState<string>(currentUser.surname || '');
  const [profileImageUrl, setProfileImageUrl] = useState<string | undefined>(currentUser.profile_image_url);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<string>(currentUser.language || 'en');
  const [selectedColorScheme, setSelectedColorScheme] = useState<string>(currentUser.color_scheme || 'vanilla');

  const [isCropperOpen, setIsCropperOpen] = useState<boolean>(false); // State for cropper dialog
  const [imageToCrop, setImageToCrop] = useState<string | null>(null); // Image source for cropper

  useEffect(() => {
    setName(currentUser.name || '');
    setSurname(currentUser.surname || '');
    setProfileImageUrl(currentUser.profile_image_url);
    setLocalPreviewUrl(null);
    setSelectedFile(null);
    setSelectedLanguage(currentUser.language || 'en');
    setSelectedColorScheme(currentUser.color_scheme || 'vanilla');
  }, [currentUser, isOpen]);

  const uploadImageToServer = async (file: File) => {
    setIsUploadingImage(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      const base64Data: string = await new Promise((resolve, reject) => {
        reader.onloadend = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result.split(',')[1]);
          } else {
            reject(new Error("Failed to read image file."));
          }
        };
        reader.onerror = (error) => {
          console.error("FileReader error:", error);
          reject(new Error("Failed to read image file."));
        };
      });

      const response = await fetch(`${API_BASE_URL}/media/upload-media`, { // Updated endpoint
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ fileBase64: base64Data, fileType: file.type, isProfileImage: true }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to upload image');
      }

      const data = await response.json();
      setProfileImageUrl(data.mediaInfo.urls.medium || data.mediaInfo.urls.original);
      setLocalPreviewUrl(null);
      showSuccess(t('common.successProfileImageUpload'));
    } catch (error) {
      console.error('Error uploading image:', error);
      showError((error as Error).message || t('common.errorUploadingImage'));
      setSelectedFile(null);
      setProfileImageUrl(currentUser.profile_image_url);
      setLocalPreviewUrl(null);
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleImageFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files[0]) {
      const file = event.target.files[0];

      if (file.size > MAX_PROFILE_IMAGE_SIZE_BYTES) {
        showError(t('common.imageSizeExceeds', { maxSize: MAX_PROFILE_IMAGE_SIZE_BYTES / (1024 * 1024) }));
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      if (!file.type.startsWith('image/')) {
        showError(t('common.onlyImageFilesAllowed'));
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      setSelectedFile(file);
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result) {
          setImageToCrop(e.target.result as string);
          setIsCropperOpen(true);
        }
      };
      reader.readAsDataURL(file);
    } else {
      setSelectedFile(null);
      setProfileImageUrl(currentUser.profile_image_url);
      setLocalPreviewUrl(null);
    }
  };

  const handleCroppedImageUpload = async (croppedBlob: Blob) => {
    const croppedFile = new File([croppedBlob], selectedFile?.name || 'profile_image.jpeg', {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
    setLocalPreviewUrl(URL.createObjectURL(croppedFile)); // Show local preview of cropped image
    await uploadImageToServer(croppedFile);
    setSelectedFile(null); // Clear selected file after upload
    setImageToCrop(null); // Clear image to crop
  };

  const handleClearImage = () => {
    setSelectedFile(null);
    setProfileImageUrl(undefined);
    setLocalPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    showSuccess(t('manageAccountDialog.profileImageCleared'));
  };

  const applyColorSchemeClass = (scheme: string) => {
    const html = document.documentElement;
    COLOR_SCHEMES.forEach(s => html.classList.remove(`theme-${s}`));
    if (scheme && scheme !== 'vanilla') {
      html.classList.add(`theme-${scheme}`);
    }
  };

  const handleColorSchemeChange = async (scheme: string) => {
    setSelectedColorScheme(scheme);
    // Instant preview
    applyColorSchemeClass(scheme);
    // Persist to server
    if (!token) return;
    try {
      const response = await fetch(`${API_BASE_URL}/users/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ color_scheme: scheme }),
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to update color scheme');
      }
      const data = await response.json();
      updateUser(data.user, data.token);
    } catch (error) {
      console.error('Error updating color scheme:', error);
      showError((error as Error).message || 'Failed to update color scheme');
      // Revert preview
      applyColorSchemeClass(currentUser.color_scheme || 'vanilla');
      setSelectedColorScheme(currentUser.color_scheme || 'vanilla');
    }
  };

  const handleSave = async () => {
    if (!token) {
      showError(t('common.authRequiredUpdateProfile'));
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch(`${API_BASE_URL}/users/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: name.trim() || null,
          surname: surname.trim() || null,
          profile_image_url: profileImageUrl || null,
          language: selectedLanguage,
          color_scheme: selectedColorScheme,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || t('common.failedToUpdateProfile'));
      }

      const data = await response.json();
      updateUser(data.user, data.token);
      i18n.changeLanguage(selectedLanguage);
      showSuccess(t('common.profileUpdatedSuccessfully'));
      onClose();
    } catch (error) {
      console.error('Error updating profile:', error);
      showError((error as Error).message || t('common.failedToUpdateProfile'));
    } finally {
      setIsSaving(false);
    }
  };

  const currentImageSrc = localPreviewUrl || profileImageUrl;

  // Field blocks, shared by both layouts: mobile composes them into cards
  // (same design language as the admin dashboard), desktop keeps the
  // original flat form.
  const avatarBlock = (
    <div className="flex flex-col items-center gap-4">
      <Avatar className="h-24 w-24">
        {currentImageSrc ? (
          <AvatarImage src={currentImageSrc} alt={currentUser.name || currentUser.username} />
        ) : (
          <AvatarFallback className="bg-primary text-primary-foreground text-4xl">
            {getAvatarInitials(currentUser.name, currentUser.username)}
          </AvatarFallback>
        )}
      </Avatar>
      <div className="flex items-center space-x-2">
        <Input
          id="profile-image-upload"
          type="file"
          accept={SUPPORTED_IMAGE_TYPES}
          onChange={handleImageFileChange}
          ref={fileInputRef}
          className="hidden"
          disabled={isSaving || isUploadingImage}
        />
        <Button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          variant="outline"
          className="flex-1 justify-center text-muted-foreground hover:ring-2 hover:ring-ring ring-inset"
          disabled={isSaving || isUploadingImage}
        >
          {isUploadingImage ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {t('common.uploading')}
            </>
          ) : (
            selectedFile ? selectedFile.name : (profileImageUrl ? t('manageAccountDialog.changeImage') : t('manageAccountDialog.uploadImage'))
          )}
        </Button>
        {profileImageUrl && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleClearImage}
            className="hover:ring-2 hover:ring-ring ring-inset"
            disabled={isSaving || isUploadingImage}
          >
            <XCircle className="h-4 w-4 text-destructive" />
          </Button>
        )}
      </div>
      {isUploadingImage && (
        <p className="text-sm text-center text-primary mt-1">{t('common.uploading')}</p>
      )}
    </div>
  );

  const infoRows = (
    <>
      <div className="flex flex-col gap-1.5 md:grid md:grid-cols-4 md:items-center md:gap-4">
        <Label htmlFor="username" className="md:text-right">
          {t('common.username')}
        </Label>
        <Input
          id="username"
          value={currentUser.username}
          className="md:col-span-3"
          disabled
        />
      </div>
      <div className="flex flex-col gap-1.5 md:grid md:grid-cols-4 md:items-center md:gap-4">
        <Label htmlFor="name" className="md:text-right">
          {t('common.name')}
        </Label>
        <Input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="md:col-span-3"
          placeholder={t('manageAccountDialog.yourFirstName')}
          disabled={isSaving || isUploadingImage}
        />
      </div>
      <div className="flex flex-col gap-1.5 md:grid md:grid-cols-4 md:items-center md:gap-4">
        <Label htmlFor="surname" className="md:text-right">
          {t('common.surname')}
        </Label>
        <Input
          id="surname"
          value={surname}
          onChange={(e) => setSurname(e.target.value)}
          className="md:col-span-3"
          placeholder={t('manageAccountDialog.yourLastName')}
          disabled={isSaving || isUploadingImage}
        />
      </div>
    </>
  );

  const preferencesRows = (
    <>
      <div className="flex flex-col gap-1.5 md:grid md:grid-cols-4 md:items-center md:gap-4">
        <Label htmlFor="language" className="md:text-right">
          {t('common.language')}
        </Label>
        <Select value={selectedLanguage} onValueChange={setSelectedLanguage} disabled={isSaving || isUploadingImage}>
          <SelectTrigger id="language" className="md:col-span-3">
            <SelectValue placeholder={t('manageAccountDialog.selectLanguage')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="en">{t('manageAccountDialog.english')}</SelectItem>
            <SelectItem value="fr">{t('manageAccountDialog.french')}</SelectItem>
            <SelectItem value="de">{t('manageAccountDialog.german')}</SelectItem>
            <SelectItem value="es">{t('manageAccountDialog.spanish')}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5 md:grid md:grid-cols-4 md:items-center md:gap-4">
        <Label className="md:text-right">{t('common.theme')}</Label>
        <div className="md:col-span-3">
          <ThreeButtonThemeToggle className="w-full justify-start" />
        </div>
      </div>
      <div className="flex flex-col gap-1.5 md:grid md:grid-cols-4 md:items-center md:gap-4">
        <Label htmlFor="color-scheme" className="md:text-right">
          {t('colorScheme.label')}
        </Label>
        <Select value={selectedColorScheme} onValueChange={handleColorSchemeChange} disabled={isSaving || isUploadingImage}>
          <SelectTrigger id="color-scheme" className="md:col-span-3">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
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
    </>
  );

  return (
    <React.Fragment>
      <Dialog open={isOpen} onOpenChange={onClose}>
        {/* Mobile: fullscreen settings page, same pattern as
            ManageJourneyDialog (md: matches useIsMobile; built-in close X
            hidden below md: it overlaps the save button in the appbar). */}
        <DialogContent className="h-[100dvh] max-h-none w-full max-w-none translate-x-[-50%] translate-y-[-50%] flex flex-col rounded-none border-0 p-0 gap-0 overflow-hidden md:max-w-[500px] md:h-auto md:max-h-[90vh] md:rounded-lg md:border md:p-6 md:gap-4 [&>button]:hidden md:[&>button]:flex">
          {isMobile ? (
            <div className="flex flex-none items-center justify-between gap-2 border-b px-3 py-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                aria-label={t('manageJourneyDialog.close')}
                disabled={isSaving || isUploadingImage}
              >
                <X className="h-5 w-5" />
              </Button>
              <h2 className="truncate text-base font-bold">{t('manageAccountDialog.manageYourAccount')}</h2>
              <Button
                size="icon"
                onClick={handleSave}
                disabled={isSaving || isUploadingImage}
                aria-label={t('common.saveChanges')}
                title={t('common.saveChanges')}
              >
                {isSaving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
              </Button>
            </div>
          ) : (
            <DialogHeader>
              <DialogTitle>{t('manageAccountDialog.manageYourAccount')}</DialogTitle>
              <DialogDescription>
                {t('manageAccountDialog.updatePersonalInfo')}
              </DialogDescription>
            </DialogHeader>
          )}
          <div className="flex-grow overflow-y-auto p-4 space-y-4">
            {isMobile ? (
              /* Mobile: card sections, same design language as the admin
                  dashboard (Profil / Informations / Préférences). */
              <>
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-xl">{t('manageAccountDialog.profileSection')}</CardTitle>
                  </CardHeader>
                  <CardContent>{avatarBlock}</CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-xl">{t('manageAccountDialog.infoSection')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">{infoRows}</CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-xl">{t('manageAccountDialog.preferencesSection')}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">{preferencesRows}</CardContent>
                </Card>
              </>
            ) : (
              <div className="space-y-4">
                {avatarBlock}
                {infoRows}
                {preferencesRows}
              </div>
            )}
          </div>
          <DialogFooter className="hidden md:flex">
            <Button variant="outline" onClick={onClose} disabled={isSaving || isUploadingImage} className="hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit">
              {t('common.cancel')}
            </Button>
            <Button onClick={handleSave} disabled={isSaving || isUploadingImage} className="hover:ring-2 hover:ring-ring">
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t('common.saving')}
                </>
              ) : (
                t('common.saveChanges')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {imageToCrop && (
        <ImageCropper
          isOpen={isCropperOpen}
          imageSrc={imageToCrop}
          onClose={() => {
            setIsCropperOpen(false);
            setImageToCrop(null);
            if (fileInputRef.current) fileInputRef.current.value = ''; // Clear file input
          }}
          onCropComplete={handleCroppedImageUpload}
        />
      )}
    </React.Fragment>
  );
};

export default ManageAccountDialog;