import { createBrowserRouter, RouterProvider } from "react-router-dom";

import Login from "./pages/Login";
import Registro from "./pages/Registro";
import Dashboard from "./pages/Dashboard";
import VentasDiarias from "./pages/VentasDiarias";
import Inventario from "./pages/Inventario";
import Lotes from "./pages/Lotes";
import Clientes from "./pages/Clientes";
import Reportes from "./pages/Reportes";
import Fianzas from "./pages/Fianzas";

import AuthLayout from "./layout/AuthLayout";
import DashboardLayout from "./layout/DashboardLayout";
import ProtectedRoute from "./routes/ProtectedRoute";

const router = createBrowserRouter([
  {
    path: "/",
    element: <AuthLayout />,
    children: [
      {
        index: true,
        element: <Login />,
      },
      {
        path: "registro",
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
            element: <Dashboard />,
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
            path: "fianzas",
            element: <Fianzas />,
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