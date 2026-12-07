import { BrowserRouter, Route, Routes } from "react-router-dom";
import AdminReviews from "./AdminReviews.jsx";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="*" element={<AdminReviews />} />
      </Routes>
    </BrowserRouter>
  );
}
