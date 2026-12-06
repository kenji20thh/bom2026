import LoginForm from "@/components/admin/LoginForm";

export const metadata = { title: "Admin login · FFWS 2026" };

export default function AdminLoginPage() {
  return (
    <div className="mx-auto flex max-w-5xl justify-center px-5 py-16">
      <LoginForm />
    </div>
  );
}
