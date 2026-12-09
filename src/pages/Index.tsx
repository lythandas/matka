"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Trash2, Plus, Compass, Edit, Loader2, X } from 'lucide-react'; // Added X icon
import { useAuth } from '@/contexts/AuthContext';
import MapComponent from '@/components/MapComponent';
import PostDetailDialog from '@/components/PostDetailDialog';
import ShineCard from '@/components/ShineCard';
import { useJourneys } from '@/contexts/JourneyContext';
import ViewToggle from '@/components/ViewToggle';
import GridPostCard from '@/components/GridPostCard';
import EditPostDialog from '@/components/EditPostDialog';
import { getAvatarInitials } from '@/lib/utils';
import { API_BASE_URL } from '@/config/api';
import { Post, JourneyCollaborator } from '@/types';
import { useCreateJourneyDialog } from '@/contexts/CreateJourneyDialogContext';
import { useThreadTitle } from '@/contexts/ThreadTitleContext';
import ManageJourneyDialog from '@/components/ManageJourneyDialog';
import SortToggle from '@/components/SortToggle';
import { format } from 'date-fns'; // Ensure format is imported
import { useTranslation } from 'react-i18next';
import { getDateFnsLocale } from '@/utils/date-locales';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile'; // Import useIsMobile
import { usePostHashLinks } from '@/hooks/usePostHashLinks';
import CreatePostFormContent from '@/components/CreatePostFormContent'; // Import the new form content
import CreatePostDialog from '@/components/CreatePostDialog'; // Import the new dialog
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"; // Import Tooltip components
import { showSuccess, showError } from '@/utils/toast'; // Import showSuccess and showError
import ListPostCard from '@/components/ListPostCard'; // Import ListPostCard
import PostActions from '@/components/PostActions'; // Import PostActions
import PostCalendarPanel from '@/components/PostCalendarPanel'; // Calendar navigation panel
import { dateKey } from '@/utils/postDates';
import { postAnchorId } from '@/utils/postHash';

const Index = () => {
  const { t } = useTranslation();
  const { isAuthenticated, user, token } = useAuth();
  const { selectedJourney, loadingJourneys, journeys, fetchJourneys } = useJourneys();
  const { setIsCreateJourneyDialogOpen } = useCreateJourneyDialog();
  const { setThreadTitleVisible } = useThreadTitle();
  const currentLocale = getDateFnsLocale();
  const isMobile = useIsMobile(); // Use the mobile hook
  const threadTitleRef = useRef<HTMLHeadingElement>(null);

  const [posts, setPosts] = useState<Post[]>([]);
  const [drafts, setDrafts] = useState<Post[]>([]);
  const [loadingPosts, setLoadingPosts] = useState<boolean>(true);
  const [loadingDrafts, setLoadingDrafts] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<'list' | 'grid' | 'map'>('list');

  const [selectedPostForDetail, setSelectedPostForDetail] = useState<Post | null>(null);
  const [selectedPostIndex, setSelectedPostIndex] = useState<number | null>(null);
  const [isDetailDialogOpen, setIsDetailDialogOpen] = useState<boolean>(false);

  // Removed isEditPostDialogOpen and postToEdit states as they are now managed by PostActions
  // const [isEditPostDialogOpen, setIsEditPostDialogOpen] = useState<boolean>(false);
  // const [postToEdit, setPostToEdit] = useState<Post | null>(null);

  const [isManageJourneyDialogOpen, setIsManageJourneyDialogOpen] = useState<boolean>(false);
  const [journeyCollaborators, setJourneyCollaborators] = useState<JourneyCollaborator[]>([]);

  // Tell the top bar when the in-page journey title scrolls out of view,
  // so it can show the journey name in the bar without duplicating it.
  useEffect(() => {
    const el = threadTitleRef.current;
    if (!el) {
      // No thread title rendered (loading / no posts): nothing duplicates
      // the name, the bar may show it.
      setThreadTitleVisible(false);
      return;
    }
    setThreadTitleVisible(true);
    const observer = new IntersectionObserver(
      ([entry]) => setThreadTitleVisible(entry.isIntersecting)
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [posts.length, drafts.length, selectedJourney?.id, setThreadTitleVisible]);

  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  const [isCreatePostDialogOpen, setIsCreatePostDialogOpen] = useState<boolean>(false); // State for the new post dialog
  const [mapRefreshKey, setMapRefreshKey] = useState(0); // New state to force map refresh

  const [postIdToScrollTo, setPostIdToScrollTo] = useState<string | null>(null); // New state for scrolling

  // Calendar navigation (spec: 2026-11-27-calendar-post-navigation):
  // day of the topmost visible post (follows the wall scroll). The
  // highlight ring state lives in usePostHashLinks (shared with deep links).
  const [currentDateKey, setCurrentDateKey] = useState<string | null>(null);
  // Controlled so the deep-link spy can suspend on the drafts tab (its cards
  // unmount there).
  const [activeTab, setActiveTab] = useState<string>('posts');

  const fetchJourneyCollaborators = useCallback(async (journeyId: string) => {
    if (!user || !user.id || !token) {
      setJourneyCollaborators([]);
      return;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/journeys/${journeyId}/collaborators`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        if (response.status === 403 || response.status === 401) {
          setJourneyCollaborators([]);
          return;
        }
        throw new Error(t('common.failedToFetchJourneyCollaborators'));
      }
      const data: JourneyCollaborator[] = await response.json();
      setJourneyCollaborators(data);
    } catch (error) {
      console.error('Error fetching journey collaborators:', error);
      showError(t('common.failedToLoadJourneyCollaborators'));
      setJourneyCollaborators([]);
    }
  }, [user, token, t]);

  const fetchPosts = async (journeyId: string) => {
    setLoadingPosts(true);
    try {
      const response = await fetch(`${API_BASE_URL}/posts?journeyId=${journeyId}&is_draft=false`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        throw new Error(t('common.failedToFetchPosts'));
      }
      const data: Post[] = await response.json();
      setPosts(data);
    } catch (error) { // Corrected syntax here
      console.error('Error fetching posts:', error);
      showError(t('common.failedToLoadPosts'));
    } finally {
      setLoadingPosts(false);
    }
  };

  const fetchDrafts = async (journeyId: string) => {
    setLoadingDrafts(true);
    try {
      const response = await fetch(`${API_BASE_URL}/posts?journeyId=${journeyId}&is_draft=true`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        throw new Error(t('indexPage.failedToFetchDrafts'));
      }
      const data: Post[] = await response.json();
      setDrafts(data);
    } catch (error) { // Corrected syntax here
      console.error('Error fetching drafts:', error);
      showError(t('indexPage.failedToLoadDrafts'));
    } finally {
      setLoadingDrafts(false);
    }
  };

  useEffect(() => {
    if (selectedJourney) {
      fetchPosts(selectedJourney.id);
      fetchDrafts(selectedJourney.id);
      fetchJourneyCollaborators(selectedJourney.id);
    } else {
      setPosts([]);
      setDrafts([]);
      setLoadingPosts(false);
      setLoadingDrafts(false);
      setJourneyCollaborators([]);
    }
  }, [selectedJourney, isAuthenticated, fetchJourneyCollaborators, token, t]);

  const handlePostCreated = (newPost: Post) => {
    setPosts((prev) => [newPost, ...prev]);
    setMapRefreshKey(prev => prev + 1); // Force map refresh
    // No need to show success toast here, it's handled in CreatePostFormContent
  };

  const handleDraftSaved = () => {
    // No need to show success toast here, it's handled in CreatePostFormContent
  };

  const handleDeletePost = async (id: string, journeyId: string, postAuthorId: string, isDraft: boolean = false) => {
    console.log(`[handleDeletePost] Function entered for ID: ${id}, isDraft: ${isDraft}`);

    if (!isAuthenticated) {
      showError(t('common.authRequiredDeletePost'));
      console.error('[handleDeletePost] Delete failed: Not authenticated.');
      return;
    }

    const isPostAuthor = user?.id === postAuthorId;
    const isJourneyOwner = selectedJourney?.user_id === user?.id;
    const isAdmin = user?.isAdmin;
    const canDeleteAsCollaborator = journeyCollaborators.some(collab => collab.user_id === user?.id && collab.can_delete_posts);

    console.log(`[handleDeletePost] Permissions check: isPostAuthor=${isPostAuthor}, isJourneyOwner=${isJourneyOwner}, isAdmin=${isAdmin}, canDeleteAsCollaborator=${canDeleteAsCollaborator}`);

    if (!isPostAuthor && !isJourneyOwner && !isAdmin && !canDeleteAsCollaborator) {
      showError(t('common.noPermissionDeletePost'));
      console.error('[handleDeletePost] Delete failed: Insufficient permissions.');
      return;
    }

    try {
      console.log(`[handleDeletePost] Sending DELETE request to ${API_BASE_URL}/posts/${id}`);
      const response = await fetch(`${API_BASE_URL}/posts/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error('[handleDeletePost] API error during delete:', errorData);
        throw new Error(errorData.message || t('common.failedToDeletePost'));
      }

      console.log(`[handleDeletePost] Post/draft ${id} deleted successfully from backend.`);

      if (isDraft) {
        setDrafts(prevDrafts => prevDrafts.filter((draft) => draft.id !== id));
        showSuccess(t('indexPage.draftDeletedSuccessfully'));
        console.log(`[handleDeletePost] Drafts state updated. Current drafts count: ${drafts.length - 1}`); // Log new count
      } else {
        setPosts(prevPosts => prevPosts.filter((post) => post.id !== id));
        showSuccess(t('common.postDeletedSuccessfully'));
        console.log(`[handleDeletePost] Posts state updated. Current posts count: ${posts.length - 1}`); // Log new count
      }
      setMapRefreshKey(prev => prev + 1); // Force map refresh after deletion
    } catch (error) {
      console.error('[handleDeletePost] Error deleting post:', error);
      showError((error as Error).message || t('common.failedToDeletePost'));
    }
  };

  const handlePostClick = useCallback((post: Post, index: number) => {
    // Mobile: the grid keeps the jump-to-post metaphor (switch to list
    // + scroll + highlight); from any other view (feed/list, map) a tap
    // opens the article view, same as desktop.
    if (isMobile && viewMode === 'grid') {
      setViewMode('list'); // Switch to list view
      setPostIdToScrollTo(post.id); // Set post to scroll to
    } else {
      setSelectedPostForDetail(post);
      setSelectedPostIndex(index);
      setIsDetailDialogOpen(true);
    }
  }, [isMobile, viewMode]);

  const handleNextPost = () => {
    if (selectedPostIndex !== null && selectedPostIndex < displayedPosts.length - 1) {
      const nextIndex = selectedPostIndex + 1;
      setSelectedPostIndex(nextIndex);
      setSelectedPostForDetail(displayedPosts[nextIndex]);
    }
  };

  const handlePreviousPost = () => {
    if (selectedPostIndex !== null && selectedPostIndex > 0) {
      const prevIndex = selectedPostIndex - 1;
      setSelectedPostIndex(prevIndex);
      setSelectedPostForDetail(displayedPosts[prevIndex]);
    }
  };

  const handleCloseDetailDialog = () => {
    console.log("[Index.tsx] handleCloseDetailDialog called.");
    setIsDetailDialogOpen(false);
    setSelectedPostForDetail(null);
    setSelectedPostIndex(null);
    setMapRefreshKey(prev => prev + 1); // Increment key to force map refresh
  };

  // Removed handleEditPost as it's now handled by PostActions
  // const handleEditPost = (post: Post) => {
  //   setPostToEdit(post);
  //   setIsEditPostDialogOpen(true);
  // };

  const handlePostUpdated = (updatedPost: Post) => {
    if (selectedJourney) {
      fetchPosts(selectedJourney.id); // Re-fetch published posts
      fetchDrafts(selectedJourney.id); // Re-fetch drafts
    }

    if (selectedPostForDetail?.id === updatedPost.id) {
      setSelectedPostForDetail(updatedPost);
    }
    setMapRefreshKey(prev => prev + 1); // Force map refresh after update
  };

  const handleSelectPostFromMap = useCallback((post: Post, index: number) => {
    handlePostClick(post, index);
  }, [handlePostClick]);

  // Effect to scroll to a specific post when postIdToScrollTo changes and viewMode is 'list'
  useEffect(() => {
    if (postIdToScrollTo && viewMode === 'list') {
      const timer = setTimeout(() => {
        const element = document.getElementById(`post-${postIdToScrollTo}`);
        if (element) {
          // Scroll the element into view
          element.scrollIntoView({ behavior: 'smooth', block: 'start' });

          // Apply an offset to account for the fixed TopBar
          // Assuming TopBar height is approximately 64px (from globals.css .sticky-calendar top value)
          const topBarHeight = 64;
          window.scrollBy(0, -topBarHeight - 16); // Add some extra padding, e.g., 16px

          setPostIdToScrollTo(null); // Clear after scrolling
        }
      }, 100); // Small delay to ensure element is rendered and positioned
      return () => clearTimeout(timer);
    }
  }, [postIdToScrollTo, viewMode, posts]); // Depend on posts to ensure they are rendered

  const handleLoadDraft = (draft: Post) => {
    // This function is now handled by CreatePostFormContent directly
    // When a draft is loaded, it should populate the form in the dialog
    showError(t('indexPage.loadDraftNotImplemented')); // Temporary message
  };

  const sortedPosts = [...posts].sort((a, b) => {
    const dateA = new Date(a.created_at).getTime();
    const dateB = new Date(b.created_at).getTime();
    return sortOrder === 'asc' ? dateA - dateB : dateB - dateA;
  });

  const sortedDrafts = [...drafts].sort((a, b) => {
    const dateA = new Date(a.created_at).getTime();
    const dateB = new Date(b.created_at).getTime();
    return dateB - dateA; // Always newest first for drafts
  });

  const displayedPosts = sortedPosts;

  // Deep links (#post= / #at=, spec: 2026-12-07-article-deep-links-design):
  // arrival opens/scrolls to the target post, scroll-spy follows the
  // topmost visible card, and the highlight ring is shared with the
  // calendar flow (highlightPost). Resolution by id, never index — survives
  // the SortToggle flip of displayedPosts.
  const { highlightedPostId, highlightPost } = usePostHashLinks({
    posts: displayedPosts,
    ready: !!selectedJourney && posts.length > 0,
    spyActive: activeTab === 'posts' && viewMode !== 'map' && !isDetailDialogOpen,
    spyScope: viewMode,
    onOpenPost: (post, index) => {
      // Force-open: deliberately bypasses handlePostClick (its mobile+grid
      // branch jumps to the list view instead) — a shared #post= link opens
      // the article, whatever the view or viewport.
      setSelectedPostForDetail(post);
      setSelectedPostIndex(index);
      setIsDetailDialogOpen(true);
    },
  });
  const hasPostsWithCoordinates = posts.some(post => post.coordinates);

  // Track the topmost visible post for the calendar's "current day" marker:
  // the first card (in display order) whose bottom passes below the reading
  // line — TopBar (~72px: py-4 + h-10 content) + ~24px margin, cf. mockup.
  // Window scroll is throttled with requestAnimationFrame (spec, Decisions).
  const READ_LINE_PX = 96;

  useEffect(() => {
    if (viewMode !== 'list') return; // list cards carry the `post-<id>` anchors
    const compute = () => {
      for (const post of displayedPosts) {
        const element = document.getElementById(postAnchorId(post.id));
        if (element && element.getBoundingClientRect().bottom > READ_LINE_PX) {
          setCurrentDateKey(dateKey(post.created_at));
          return;
        }
      }
    };
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        compute();
      });
    };
    compute(); // initial position: topmost post on load
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [displayedPosts, viewMode]);

  // Calendar date click: switch to list view if needed, then reuse the
  // existing postIdToScrollTo effect (scrollIntoView + TopBar compensation).
  // The current-day ring is set immediately; the confirmation scroll follows.
  const handleCalendarDateSelect = useCallback((key: string, postId: string) => {
    if (viewMode !== 'list') setViewMode('list');
    setCurrentDateKey(key);
    setPostIdToScrollTo(postId);
    highlightPost(postId);
  }, [viewMode, highlightPost]);

  // The highlight ring (1.6 s auto-clear) is owned by usePostHashLinks.

  const canCreatePostUI = isAuthenticated && selectedJourney && (user?.id === selectedJourney.user_id || user?.isAdmin || journeyCollaborators.some(collab => collab.user_id === user?.id && collab.can_publish_posts));
  const canCreateJourneyUI = isAuthenticated;

  let mainContent;

  if (!isAuthenticated) {
    mainContent = null;
  } else if (selectedJourney) {
    mainContent = (
      <>
        {!isMobile && canCreatePostUI && ( // Render inline form on desktop if user can create posts
          <Card className="shadow-lg shadow-neon mb-8 mx-auto w-full max-w-3xl">
            <CardHeader className="flex flex-row items-center justify-center">
              <CardTitle className="text-2xl font-bold">{t('indexPage.shareYourDay')}</CardTitle>
            </CardHeader>
            <CardContent>
              <CreatePostFormContent
                selectedJourney={selectedJourney}
                user={user}
                token={token}
                journeyCollaborators={journeyCollaborators}
                onPostCreated={handlePostCreated}
                onDraftSaved={handleDraftSaved}
                fetchDrafts={fetchDrafts}
                fetchPosts={fetchPosts}
              />
            </CardContent>
          </Card>
        )}

        {(posts.length > 0 || drafts.length > 0) && (
          <>
            <h2 ref={threadTitleRef} className="text-2xl font-bold text-foreground truncate">
              {selectedJourney.name}
            </h2>
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full mt-8">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="posts">{t('indexPage.publishedPosts')}</TabsTrigger>
              <TabsTrigger value="drafts">{t('indexPage.drafts')}</TabsTrigger>
            </TabsList>
            <TabsContent value="posts" className="mt-4">
              {displayedPosts.length > 0 && (
                <div className="relative flex items-center justify-center mb-6 h-10 gap-2">
                  <div className="absolute left-0 flex items-center gap-2">
                    <SortToggle sortOrder={sortOrder} onSortOrderChange={setSortOrder} />
                  </div>
                  <ViewToggle viewMode={viewMode} onViewModeChange={setViewMode} />
                </div>
              )}

              {loadingPosts ? (
                <p className="text-center text-muted-foreground">{t('indexPage.loadingPosts')}</p>
              ) : displayedPosts.length === 0 && selectedJourney ? (
                <div className="text-center py-12">
                  <Compass className="h-24 w-24 mx-auto text-muted-foreground/60 mb-4" />
                  <p className="text-xl text-muted-foreground font-semibold">
                    {t('indexPage.yourJourneyAwaits')}
                  </p>
                  {isAuthenticated && canCreatePostUI && (
                    <p className="text-md text-muted-foreground mt-2">
                      {t('indexPage.useShareSection')}
                    </p>
                  )}
                </div>
              ) : (
                viewMode === 'list' ? (
                  <div className="space-y-6">
                    {displayedPosts.map((post, index) => {
                      const isPostAuthor = user?.id === post.user_id;
                      const isJourneyOwner = selectedJourney?.user_id === user?.id;
                      const isAdmin = user?.isAdmin;
                      const canModifyAsCollaborator = journeyCollaborators.some(collab => collab.user_id === user?.id && collab.can_modify_post);
                      const canDeleteAsCollaborator = journeyCollaborators.some(collab => collab.user_id === user?.id && collab.can_delete_posts);

                      const canEditPost = isPostAuthor || isJourneyOwner || isAdmin || canModifyAsCollaborator;
                      const canDeletePost = isPostAuthor || isJourneyOwner || isAdmin || canDeleteAsCollaborator;

                      return (
                        <ListPostCard
                          key={post.id}
                          post={post}
                          onClick={() => handlePostClick(post, index)}
                          id={postAnchorId(post.id)}
                          canEdit={canEditPost}
                          canDelete={canDeletePost}
                          onPostUpdated={handlePostUpdated}
                          onPostDeleted={handleDeletePost}
                          journeyOwnerId={selectedJourney.user_id}
                          journeyCollaborators={journeyCollaborators}
                          className={cn(
                            post.id === highlightedPostId &&
                              'ring-2 ring-primary ring-offset-2 ring-offset-background',
                          )}
                        />
                      );
                    })}
                  </div>
                ) : viewMode === 'grid' ? (
                  <div className="grid grid-cols-2 landscape:grid-cols-3 sm:grid-cols-2 sm:landscape:grid-cols-3 lg:grid-cols-3 gap-6">
                    {displayedPosts.map((post, index) => {
                      const isPostAuthor = user?.id === post.user_id;
                      const isJourneyOwner = selectedJourney?.user_id === user?.id;
                      const isAdmin = user?.isAdmin;
                      const canModifyAsCollaborator = journeyCollaborators.some(collab => collab.user_id === user?.id && collab.can_modify_post);
                      const canDeleteAsCollaborator = journeyCollaborators.some(collab => collab.user_id === user?.id && collab.can_delete_posts);

                      const canEditPost = isPostAuthor || isJourneyOwner || isAdmin || canModifyAsCollaborator;
                      const canDeletePost = isPostAuthor || isJourneyOwner || isAdmin || canDeleteAsCollaborator;

                      return (
                        <GridPostCard
                          key={post.id}
                          post={post}
                          onClick={() => handlePostClick(post, index)}
                          id={postAnchorId(post.id)}
                          canEdit={canEditPost}
                          canDelete={canDeletePost}
                          onPostUpdated={handlePostUpdated}
                          onPostDeleted={handleDeletePost}
                          journeyOwnerId={selectedJourney.user_id}
                          journeyCollaborators={journeyCollaborators}
                          className={cn(
                            post.id === highlightedPostId &&
                              'ring-2 ring-primary ring-offset-2 ring-offset-background',
                          )}
                        />
                      );
                    })}
                  </div>
                ) : ( // viewMode === 'map'
                  hasPostsWithCoordinates ? (
                    <div className="w-full h-[70vh] rounded-md overflow-hidden">
                      <MapComponent
                        posts={displayedPosts}
                        onMarkerClick={handleSelectPostFromMap}
                        className="w-full h-full"
                        zoom={7}
                        mapRefreshKey={mapRefreshKey} // Pass the new key here
                      />
                    </div>
                  ) : (
                    <div className="text-center py-12">
                      <Compass className="h-24 w-24 mx-auto text-muted-foreground/60 mb-4" />
                      <p className="text-xl text-muted-foreground font-semibold">
                        {t('indexPage.noPostsWithLocation')}
                      </p>
                      <p className="text-md text-muted-foreground mt-2">
                        {t('indexPage.addPostsWithLocation')}
                      </p>
                    </div>
                  )
                )
              )}
            </TabsContent>
            <TabsContent value="drafts" className="mt-4">
              {loadingDrafts ? (
                <p className="text-center text-muted-foreground">{t('indexPage.loadingDrafts')}</p>
              ) : sortedDrafts.length === 0 ? (
                <div className="text-center py-12">
                  <Compass className="h-24 w-24 mx-auto text-muted-foreground/60 mb-4" />
                  <p className="text-xl text-muted-foreground font-semibold">
                    {t('indexPage.noDraftsYet')}
                  </p>
                  <p className="text-md text-muted-foreground mt-2">
                    {t('indexPage.saveWorkAsDraft')}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {sortedDrafts.map((draft) => {
                    const isDraftAuthor = user?.id === draft.user_id;
                    const isJourneyOwner = selectedJourney?.user_id === user?.id;
                    const isAdmin = user?.isAdmin;
                    const canModifyAsCollaborator = journeyCollaborators.some(collab => collab.user_id === user?.id && collab.can_modify_post);
                    const canDeleteAsCollaborator = journeyCollaborators.some(collab => collab.user_id === user?.id && collab.can_delete_posts);

                    const canEditDraft = isDraftAuthor || isJourneyOwner || isAdmin || canModifyAsCollaborator;
                    const canDeleteDraft = isDraftAuthor || isJourneyOwner || isAdmin || canDeleteAsCollaborator;

                    return (
                      <Card key={draft.id} className={cn("p-4 flex items-center justify-between")}>
                        <div>
                          <p className="font-semibold">{draft.title || draft.message.substring(0, 50) + (draft.message.length > 50 ? '...' : '') || t('indexPage.untitledDraft')}</p>
                          <p className="text-sm text-muted-foreground">
                            {format(new Date(draft.created_at), 'PPP p', { locale: currentLocale })}
                          </p>
                        </div>
                        <div className="flex space-x-2">
                          <PostActions
                            post={draft}
                            canEdit={canEditDraft}
                            canDelete={canDeleteDraft}
                            onPostUpdated={handlePostUpdated}
                            onPostDeleted={handleDeletePost}
                            journeyOwnerId={selectedJourney.user_id}
                            journeyCollaborators={journeyCollaborators}
                          />
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </TabsContent>
            </Tabs>
          </>
        )}
      </>
    );
  } else if (!loadingJourneys && journeys.length === 0) {
    mainContent = (
      <div className="text-center py-12">
        <Compass className="h-24 w-24 mx-auto text-muted-foreground/60 mb-4" />
        <p className="text-xl text-muted-foreground font-semibold">
          {t('indexPage.noJourneysYet')}
        </p>
        <p className="text-md text-muted-foreground mt-2 mb-4">
          {t('indexPage.startByCreatingJourney')}
        </p>
        {canCreateJourneyUI && (
          <Button
            onClick={() => setIsCreateJourneyDialogOpen(true)}
            className="mt-4 bg-primary hover:bg-primary/90 text-primary-foreground hover:ring-2 hover:ring-ring"
          >
            <Plus className="mr-2 h-4 w-4" /> {t('createJourneyDialog.createNewJourney')}
          </Button>
        )}
      </div>
    );
  } else {
    mainContent = (
      <div className="text-center py-12">
        <Loader2 className="h-12 w-12 animate-spin text-primary mb-4" />
        <p className="text-lg text-muted-foreground">{t('indexPage.loadingJourneys')}</p>
      </div>
    );
  }

  return (
    <div className="w-full mx-auto p-4 sm:p-6 lg:p-8 flex flex-col flex-grow h-full max-w-3xl">
      {mainContent}

      {/* Calendar navigation: fixed panel glued to this column's left edge
          (desktop only, hidden below xl); the wall stays centered. */}
      {isAuthenticated && selectedJourney && displayedPosts.length > 0 && (
        <PostCalendarPanel
          key={selectedJourney.id} // reset internal month state on journey switch
          posts={displayedPosts}
          currentDateKey={currentDateKey}
          onDateSelect={handleCalendarDateSelect}
        />
      )}

      {/* Floating Action Button for Mobile */}
      {isMobile && isAuthenticated && selectedJourney && canCreatePostUI && (
        <Button
          className="fab-button" // Applied the custom class here
          onClick={() => setIsCreatePostDialogOpen(true)}
          aria-label={t('indexPage.createNewPost')}
        >
          <Plus className="h-6 w-6" />
        </Button>
      )}

      {/* Create Post Dialog (for mobile or if explicitly opened) */}
      {isAuthenticated && selectedJourney && canCreatePostUI && (
        <CreatePostDialog
          isOpen={isCreatePostDialogOpen}
          onClose={() => setIsCreatePostDialogOpen(false)}
          selectedJourney={selectedJourney}
          user={user}
          token={token}
          journeyCollaborators={journeyCollaborators}
          onPostCreated={handlePostCreated}
          onDraftSaved={handleDraftSaved}
          fetchDrafts={fetchDrafts}
          fetchPosts={fetchPosts}
        />
      )}

      {/* Now using PostDetailDialog again */}
      {selectedPostForDetail && isDetailDialogOpen && (
        <PostDetailDialog
          post={selectedPostForDetail}
          isOpen={isDetailDialogOpen}
          onClose={handleCloseDetailDialog}
          currentIndex={selectedPostIndex !== null ? selectedPostIndex : -1}
          totalPosts={displayedPosts.length}
          onNext={handleNextPost}
          onPrevious={handlePreviousPost}
          journey={selectedJourney}
        />
      )}

      {/* Removed EditPostDialog from here as it's now managed by PostActions */}
      {/* {postToEdit && selectedJourney && (
        <EditPostDialog
          isOpen={isEditPostDialogOpen}
          onClose={() => { setIsEditPostDialogOpen(false); setPostToEdit(null); }}
          post={postToEdit}
          onUpdate={handlePostUpdated}
          journeyOwnerId={selectedJourney.user_id}
          journeyCollaborators={journeyCollaborators}
        />
      )} */}

      {selectedJourney && (
        <ManageJourneyDialog
          isOpen={isManageJourneyDialogOpen}
          onClose={() => { setIsManageJourneyDialogOpen(false); fetchJourneys(); }}
          journey={selectedJourney}
          onJourneyUpdated={() => {
            fetchJourneys();
            fetchJourneyCollaborators(selectedJourney.id);
            fetchPosts(selectedJourney.id);
            fetchDrafts(selectedJourney.id);
          }}
        />
      )}
    </div>
  );
};

export default Index;