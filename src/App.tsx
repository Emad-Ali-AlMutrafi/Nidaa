import { useState, useEffect } from 'react';
import { getStoredStaffUser, clearStaffSession, checkCurrentSession, saveStaffSession, getStoredStaffToken } from './lib/api';
import { StaffUser } from './types/announcement';
import { ParentPage } from './pages/ParentPage';
import { LoginPage } from './pages/LoginPage';
import { StaffPage } from './pages/StaffPage';
import { AdminPage } from './pages/AdminPage';
import { FirstLoginChangePassword } from './components/staff/FirstLoginChangePassword';

export default function App() {
  const [currentPath, setCurrentPath] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return window.location.pathname || '/';
    }
    return '/';
  });

  const [staffUser, setStaffUser] = useState<StaffUser | null>(() => getStoredStaffUser());

  // Listen to browser forward/backward navigation
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Periodic and on-mount session integrity verification (Server-Side)
  // Ensures disabled senders (is_active = false) are immediately evicted even with active session!
  useEffect(() => {
    if (!staffUser) return;

    let isMounted = true;
    checkCurrentSession().then((res) => {
      if (!isMounted) return;
      if (!res.isValid) {
        // Only evict if there is truly no stored session or explicitly deactivated
        if (!getStoredStaffUser()) {
          clearStaffSession();
          setStaffUser(null);
          navigateTo('/login');
        }
      } else if (res.user) {
        setStaffUser((prev) => {
          if (!prev) return res.user!;
          // Once must_change_password is false in the current session, NEVER revert it back to true
          const mustChange = prev.must_change_password === false ? false : Boolean(res.user?.must_change_password);
          return {
            ...prev,
            ...res.user,
            must_change_password: mustChange,
          };
        });
      }
    });

    return () => {
      isMounted = false;
    };
  }, [currentPath]);

  const navigateTo = (path: string) => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', path);
      setCurrentPath(path);
      window.scrollTo(0, 0);
    }
  };

  const pathnameOnly = currentPath.split('?')[0] || '/';
  const schoolMatch = pathnameOnly.match(/^\/s\/([a-zA-Z0-9-]+)\/?$/);

  // Route protection logic
  useEffect(() => {
    // 1. If trying to access /send or /admin without authenticated session -> /login
    if ((pathnameOnly === '/send' || pathnameOnly === '/admin') && !staffUser) {
      navigateTo('/login');
    }

    // 2. Sender trying to access /admin -> unauthorized, redirect to /send
    if (pathnameOnly === '/admin' && staffUser && staffUser.role !== 'admin') {
      navigateTo('/send');
    }

    // 3. User on /login already authenticated and changed password
    if (pathnameOnly === '/login' && staffUser && !staffUser.must_change_password) {
      if (staffUser.role === 'admin') {
        navigateTo('/admin');
      } else {
        navigateTo('/send');
      }
    }
  }, [pathnameOnly, staffUser]);

  const handleLoginSuccess = (user: StaffUser) => {
    setStaffUser(user);
    if (!user.must_change_password) {
      if (user.role === 'admin') {
        navigateTo('/admin');
      } else {
        navigateTo('/send');
      }
    }
  };

  const handleLogout = () => {
    clearStaffSession();
    setStaffUser(null);
    navigateTo('/login');
  };

  const openSchoolParentView = (slug?: string) => {
    if (slug && slug !== 'main') {
      navigateTo(`/s/${slug}`);
    } else {
      navigateTo('/');
    }
  };

  // Mandatory First Login Password Change Gate
  // If user is logged in with a temporary password, block access to /send and /admin until changed
  if (staffUser && staffUser.must_change_password) {
    return (
      <FirstLoginChangePassword
        user={staffUser}
        onSuccess={(updatedUser) => {
          const cleanUser: StaffUser = {
            ...updatedUser,
            must_change_password: false,
          };
          saveStaffSession(getStoredStaffToken() || 'token', cleanUser);
          setStaffUser(cleanUser);
          if (cleanUser.role === 'admin') {
            navigateTo('/admin');
          } else {
            navigateTo('/send');
          }
        }}
        onLogout={handleLogout}
      />
    );
  }

  // Render based on current path
  if (pathnameOnly === '/login') {
    return (
      <LoginPage
        onLoginSuccess={handleLoginSuccess}
        onNavigateParent={openSchoolParentView}
      />
    );
  }

  if (pathnameOnly === '/admin') {
    if (!staffUser) {
      return (
        <LoginPage
          onLoginSuccess={handleLoginSuccess}
          onNavigateParent={openSchoolParentView}
        />
      );
    }

    // Privilege check: Senders cannot access /admin
    if (staffUser.role !== 'admin') {
      return (
        <StaffPage
          user={staffUser}
          onLogout={handleLogout}
          onOpenParentView={openSchoolParentView}
        />
      );
    }

    return (
      <AdminPage
        user={staffUser}
        onLogout={handleLogout}
        onNavigateSend={() => navigateTo('/send')}
        onNavigateParent={openSchoolParentView}
      />
    );
  }

  if (pathnameOnly === '/send') {
    if (!staffUser) {
      return (
        <LoginPage
          onLoginSuccess={handleLoginSuccess}
          onNavigateParent={openSchoolParentView}
        />
      );
    }
    return (
      <StaffPage
        user={staffUser}
        onLogout={handleLogout}
        onOpenParentView={openSchoolParentView}
        onNavigateAdmin={() => navigateTo('/admin')}
      />
    );
  }

  // Independent School Public View (Route: '/s/:slug')
  if (schoolMatch) {
    const slug = schoolMatch[1];
    return (
      <ParentPage
        schoolSlug={slug}
        onNavigateHome={() => navigateTo('/')}
        onNavigateStaff={() => {
          if (staffUser) {
            if (staffUser.role === 'admin') {
              navigateTo('/admin');
            } else {
              navigateTo('/send');
            }
          } else {
            navigateTo(`/login?school=${encodeURIComponent(slug)}`);
          }
        }}
      />
    );
  }

  // Default is Main School Parent view (Route: '/')
  return (
    <ParentPage
      onNavigateStaff={() => {
        if (staffUser) {
          if (staffUser.role === 'admin') {
            navigateTo('/admin');
          } else {
            navigateTo('/send');
          }
        } else {
          navigateTo('/login');
        }
      }}
    />
  );
}
