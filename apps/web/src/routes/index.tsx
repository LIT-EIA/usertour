import { useAppContext } from '@/contexts/app-context';
import { Navigate, RouteObject, createBrowserRouter } from 'react-router-dom';
import config, { CustomRouteConfig } from './config';
import { PageTitle } from './page-title';

const CustomRoute = ({
  loginRequired = true,
  redirectIfLogged = true,
  layout: Layout,
  component: Component,
  title,
  requiresCompanies = false,
}: CustomRouteConfig) => {
  const page = Layout ? (
    <Layout>
      <Component />
    </Layout>
  ) : (
    <Component />
  );
  const children = (
    <>
      <PageTitle route={title} />
      {page}
    </>
  );
  const { userInfo, globalConfig } = useAppContext();
  const isLoggedIn = !!userInfo;

  // Companies stay hidden until the server says otherwise, so wait for its config.
  if (requiresCompanies && isLoggedIn) {
    if (!globalConfig) {
      return null;
    }
    if (globalConfig.hideCompanies !== false) {
      return <Navigate to="/env/1/flows" replace />;
    }
  }

  if (loginRequired) {
    if (isLoggedIn) {
      return children;
    }
    const redirectUri = window.location.pathname + window.location.search;
    return <Navigate to={`/auth/signin?redirect_uri=${encodeURIComponent(redirectUri)}`} replace />;
  }
  return isLoggedIn && redirectIfLogged ? <Navigate to="/env/1/flows" replace /> : children;
};

const combineRoutes = () => {
  return config.map((cfg) => ({
    id: cfg.id,
    path: cfg.path,
    element: <CustomRoute {...cfg} />,
  })) as RouteObject[];
};

const router = createBrowserRouter(combineRoutes(), { basename: '/' });

export default router;
