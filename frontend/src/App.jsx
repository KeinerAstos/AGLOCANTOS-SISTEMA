import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";

import Login from "./pages/Login";
import Registro from "./pages/Registro";
import CatalogoInicio from "./pages/CatalogoInicio";
import CatalogoPublico from "./pages/CatalogoPublico";
import ProductoPublico from "./pages/ProductoPublico";
import CatalogoAdmin from "./pages/CatalogoAdmin";
import ConfiguracionEmpresa from "./pages/ConfiguracionEmpresa";
import EstacionImpresion from "./pages/EstacionImpresion";
import VentasDiarias from "./pages/VentasDiarias";
import Inventario from "./pages/Inventario";
import Lotes from "./pages/Lotes";
import Clientes from "./pages/Clientes";
import Reportes from "./pages/Reportes";
import VentasOperacion from "./pages/VentasOperacion";
import ProduccionDespieces from "./pages/ProduccionDespieces";
import Fianzas from "./pages/Fianzas";
import FacturasCanceladas from "./pages/FacturasCanceladas";
import Bodegas from "./pages/Bodegas";
import TrasladosBodega from "./pages/TrasladosBodega";
import Inversiones from "./pages/Inversiones";

import AuthLayout from "./layout/AuthLayout";
import DashboardLayout from "./layout/DashboardLayout";
import ProtectedRoute from "./routes/ProtectedRoute";

const router = createBrowserRouter([
  {
    path: "/",
    element: <CatalogoInicio />,
  },
  {
    path: "/catalogo",
    element: <CatalogoPublico />,
  },
  {
    path: "/producto/:slug",
    element: <ProductoPublico />,
  },
  {
    path: "/login",
    element: <AuthLayout />,
    children: [
      {
        index: true,
        element: <Login />,
      },
    ],
  },
  {
    path: "/registro",
    element: <AuthLayout />,
    children: [
      {
        index: true,
        element: <Registro />,
      },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: "/app",
        element: <DashboardLayout />,
        children: [
          {
            index: true,
            element: <Navigate to="ventas" replace />,   // sin dashboard: se entra directo a Ventas diarias
          },
          {
            path: "ventas",
            element: <VentasDiarias />,
          },
          {
            path: "inventario",
            element: <Inventario />,
          },
          {
            path: "lotes",
            element: <Lotes />,
          },
          {
            path: "clientes",
            element: <Clientes />,
          },
          {
            path: "reportes",
            element: <Reportes />,
          },
          {
            path: "catalogo-admin",
            element: <CatalogoAdmin />,
          },
          {
            path: "configuracion",
            element: <ConfiguracionEmpresa />,
          },
          {
            path: "estacion-impresion",
            element: <EstacionImpresion />,
          },
          {
            path: "historial-ventas",
            element: <VentasOperacion />,
          },
          {
            path: "produccion/despieces",
            element: <ProduccionDespieces />,
          },
          {
            path: "fianzas",
            element: <Fianzas />,
          },
          {
            path: "facturas-canceladas",
            element: <FacturasCanceladas /> ,
          },
          {
            path: "bodegas",
            element: <Bodegas />,
          },
          {
            path: "traslados",
            element: <TrasladosBodega />,
          },
          {
            path: "inversiones",
            element: <Inversiones />,
          },
        ],
      },
    ],
  },
]);

function App() {
  return <RouterProvider router={router} />;
}

export default App;