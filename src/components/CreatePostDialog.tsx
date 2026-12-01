"use client";

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription, // Import DialogDescription
} from "@/components/ui/dialog";
import CreatePostFormContent from './CreatePostFormContent';
import { Journey, User, Post, JourneyCollaborator } from '@/types';
import { useTranslation } from 'react-i18next';

interface CreatePostDialogProps {
  isOpen: boolean;
  onClose: () => void;
  selectedJourney: Journey | null;
  user: User | null;
  token: string | null;
  journeyCollaborators: JourneyCollaborator[];
  onPostCreated: (newPost: Post) => void;
  onDraftSaved: () => void;
  fetchDrafts: (journeyId: string) => Promise<void>;
  fetchPosts: (journeyId: string) => Promise<void>;
}

const CreatePostDialog: React.FC<CreatePostDialogProps> = ({
  isOpen,
  onClose,
  selectedJourney,
  user,
  token,
  journeyCollaborators,
  onPostCreated,
  onDraftSaved,
  fetchDrafts,
  fetchPosts,
}) => {
  const { t } = useTranslation();

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      {/* Mobile: fullscreen composer (the form itself renders the top bar
          and the bottom action bar); desktop keeps the centered dialog.
          md: (768px) matches useIsMobile — sm: (640px) would leave a gap. */}
      <DialogContent className="h-[100dvh] max-h-none w-full max-w-none translate-x-[-50%] translate-y-[-50%] rounded-none border-0 p-0 gap-0 overflow-hidden md:max-w-[500px] md:h-auto md:max-h-[90vh] md:rounded-lg md:border md:p-6 md:gap-4 md:overflow-y-auto [&>button]:hidden md:[&>button]:flex">
        {/* Hide the built-in close X below md: the composer's own top bar
            (close / draft / publish) sits exactly where it renders. */}
        <DialogHeader className="hidden md:flex">
          <DialogTitle>{t('indexPage.createNewPost')}</DialogTitle>
          <DialogDescription>
            {t('createPostDialog.description')} {/* Added DialogDescription */}
          </DialogDescription>
        </DialogHeader>
        <CreatePostFormContent
          selectedJourney={selectedJourney}
          user={user}
          token={token}
          journeyCollaborators={journeyCollaborators}
          onPostCreated={onPostCreated}
          onDraftSaved={onDraftSaved}
          fetchDrafts={fetchDrafts}
          fetchPosts={fetchPosts}
          onClose={onClose}
        />
      </DialogContent>
    </Dialog>
  );
};

export default CreatePostDialog;