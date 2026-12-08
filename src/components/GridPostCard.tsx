"use client";

import React from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getAvatarInitials } from '@/lib/utils';
import { Post, JourneyCollaborator } from '@/types'; // Import JourneyCollaborator
import { Compass, MapPin } from 'lucide-react'; // Import the Compass icon
import { useTranslation } from 'react-i18next'; // Import useTranslation
import { getDateFnsLocale } from '@/utils/date-locales'; // Import the locale utility
import { format } from 'date-fns'; // Import format for date formatting
import MapComponent from './MapComponent'; // Import MapComponent
import PostActions from './PostActions'; // Import PostActions
import { useImagePreload } from '@/hooks/useImagePreload';
import { useInViewOnce } from '@/hooks/useInViewOnce';
import { thumbnailUrl, THUMB_WIDTHS, currentDialogThumbWidth } from '@/utils/mediaUrls';

interface GridPostCardProps {
  post: Post;
  onClick: () => void;
  className?: string;
  id?: string; // DOM anchor (post-<id>), same as ListPostCard
  canEdit: boolean; // New prop
  canDelete: boolean; // New prop
  onPostUpdated: (updatedPost: Post) => void; // New prop
  onPostDeleted: (id: string, journeyId: string, postAuthorId: string, isDraft: boolean) => Promise<void>; // New prop
  journeyOwnerId: string; // New prop
  journeyCollaborators: JourneyCollaborator[]; // New prop
}

const GridPostCard: React.FC<GridPostCardProps> = ({
  post,
  onClick,
  className,
  id,
  canEdit,
  canDelete,
  onPostUpdated,
  onPostDeleted,
  journeyOwnerId,
  journeyCollaborators,
}) => {
  const { t } = useTranslation(); // Initialize useTranslation
  const firstMedia = post.media_items?.[0]; // Get the first media item
  const displayName = post.author_name && post.author_surname ? `${post.author_name} ${post.author_surname}` : post.author_name || post.author_username;
  const currentLocale = getDateFnsLocale(); // Get the current date-fns locale
  const formattedDate = format(new Date(post.created_at), 'P', { locale: currentLocale }); // Format date in short format

  let mediaElement: React.ReactNode = null;

  // Full-resolution URL of the first image: what the fullscreen view shows.
  // The background preload warms the dialog variant (w800) once the card
  // nears the viewport — the original is only fetched on fullscreen.
  const firstImageUrl = firstMedia?.type === 'image'
    ? (firstMedia.urls.large ?? firstMedia.urls.original ?? firstMedia.urls.medium)
    : undefined;
  const [gridCardRef, gridCardInView] = useInViewOnce<HTMLDivElement>();
  useImagePreload(
    firstImageUrl ? [thumbnailUrl(firstImageUrl, currentDialogThumbWidth()) ?? firstImageUrl] : [],
    gridCardInView,
  );

  if (firstMedia?.type === 'image') {
    mediaElement = (
      <img
        src={thumbnailUrl(firstMedia.urls.medium || firstMedia.urls.original, THUMB_WIDTHS.cardLarge) || '/placeholder.svg'}
        alt={post.title || t('common.postImage')}
        className="object-cover w-full h-full"
        loading="lazy"
        onError={(e) => {
          // Failed thumbnail: retry the original before giving up on the
          // placeholder (attribute read back: element.src is absolute).
          const img = e.currentTarget;
          if (img.getAttribute('src')?.startsWith('/thumbs/')) {
            img.onerror = () => {
              img.onerror = null;
              img.src = '/placeholder.svg';
            };
            img.src = firstMedia.urls.medium || firstMedia.urls.original || '/placeholder.svg';
            return;
          }
          img.src = '/placeholder.svg';
          img.onerror = null;
        }}
      />
    );
  } else if (firstMedia?.type === 'video') {
    mediaElement = (
      <video
        src={firstMedia.url}
        controls={false} // No controls for grid card, maybe show play icon overlay
        muted
        loop
        className="object-cover w-full h-full"
      />
    );
  } else if (post.coordinates) { // New condition: if no media but has coordinates
    mediaElement = (
      <MapComponent coordinates={post.coordinates} className="w-full h-full" zoom={12} />
    );
  } else {
    // If no image/video and no coordinates, display the Matka compass logo and title
    mediaElement = (
      <div className="flex flex-col items-center justify-center w-full h-full bg-muted p-4 text-center">
        <Compass className="h-16 w-16 text-primary mb-4" />
        <h3 className="text-xl font-bold text-foreground line-clamp-3">
          {post.title || post.message.substring(0, 50) + (post.message.length > 50 ? '...' : '') || t('gridPostCard.untitledPost')}
        </h3>
      </div>
    );
  }

  return (
    <Card
      ref={gridCardRef}
      className={cn(
        "relative overflow-hidden rounded-lg shadow-md cursor-pointer group hover:ring-2 hover:ring-ring hover:shadow-neon transition-all duration-200",
        className
      )}
      onClick={onClick}
      id={id}
    >
      <CardContent className="p-0">
        <AspectRatio ratio={1 / 1}>
          {mediaElement}
        </AspectRatio>
        <div className="absolute top-2 right-2 z-10 flex space-x-1">
          <PostActions
            post={post}
            canEdit={canEdit}
            canDelete={canDelete}
            onPostUpdated={onPostUpdated}
            onPostDeleted={onPostDeleted}
            journeyOwnerId={journeyOwnerId}
            journeyCollaborators={journeyCollaborators}
          />
        </div>
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-3 text-white text-sm font-semibold">
          {post.title && (
            <p className="truncate mb-1 flex items-center">
              {post.title}
            </p>
          )}
          <div className="flex items-center text-xs text-foreground/80">
            <Avatar className="h-8 w-8 mr-2"> {/* Increased avatar size */}
              {post.author_profile_image_url ? (
                <AvatarImage src={post.author_profile_image_url} alt={displayName} />
              ) : (
                <AvatarFallback className="bg-primary text-primary-foreground text-sm"> {/* Adjusted fallback text size */}
                  {getAvatarInitials(post.author_name, post.author_username)}
                </AvatarFallback>
              )}
            </Avatar>
            <div>
              <span>{displayName}</span>
              <p className="text-xs font-normal text-foreground/80 flex items-center gap-1">
                {formattedDate}
                {post.coordinates && (
                  <span title={t('common.hasLocation')} className="inline-flex">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-label={t('common.hasLocation')} />
                  </span>
                )}
              </p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default GridPostCard;