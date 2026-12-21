import { render, screen } from "@testing-library/react";
import { Button } from "@/components/ui/button";

test("button uses the visible label and cannot submit by accident", () => {
  render(<Button>Save changes</Button>);
  const button = screen.getByRole("button", { name: "Save changes" });
  expect(button.getAttribute("type")).toBe("button");
});
