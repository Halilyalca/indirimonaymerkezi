import { Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Products from "@/pages/Products";
import Requests from "@/pages/Requests";
import Upload from "@/pages/Upload";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Dashboard />} />
        <Route path="/urunler" element={<Products />} />
        <Route path="/talepler" element={<Requests />} />
        <Route path="/yukleme" element={<Upload />} />
        <Route path="*" element={<Dashboard />} />
      </Routes>
      {/* bottom-right: top-right would overlay the header's bell / logout controls */}
      <Toaster position="bottom-right" richColors />
    </>
  );
}
