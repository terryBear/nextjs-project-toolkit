import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="mx-auto grid min-h-screen max-w-2xl content-center gap-6 px-6">
      <h1 className="text-4xl font-semibold tracking-tight">Workspace</h1>
      <details>
        <summary className="cursor-pointer">Project checks</summary>
        <p className="py-3">Run the checks before opening a pull request.</p>
        <form action="/">
          <Button type="submit">Back to start</Button>
        </form>
      </details>
    </main>
  );
}
