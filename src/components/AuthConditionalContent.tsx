"use client";

import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import AppLayout from '@/components/AppLayout';
import Index from '@/pages/Index';
import LoginPage from '@/pages/LoginPage';
import NotFound from '@/pages/NotFound';
import PublicJourneyPage from '@/pages/PublicJourneyPage';
import PublicPageLayout from './PublicPageLayout';

const AuthConditionalContent: React.FC = () => {
  const { isAuthenticated, isAuthLoading } = useAuth();

  // Show a loading spinner while validating the stored token
  if (isAuthLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <Routes>
      {/* Public Journey Route - always uses PublicPageLayout */}
      <Route path="/public-journey/:publicLinkId" element={<PublicPageLayout />}>
        <Route index element={<PublicJourneyPage />} />
      </Route>

      {isAuthenticated ? (
        <Route path="/" element={<AppLayout />}>
          <Route index element={<Index />} />
          {/* The admin dashboard is now a dialog opened from the profile
              menu (same window as account/journey management) — the old
              route just redirects home. */}
          <Route path="/admin" element={<Navigate to="/" replace />} />
          {/* ADD ALL CUSTOM AUTHENTICATED ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Route>
      ) : (
        <>
          <Route path="/" element={<LoginPage />} />
          {/* Redirect any other path to login if not authenticated, unless it's a public journey */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </>
      )}
    </Routes>
  );
};

export default AuthConditionalContent;
