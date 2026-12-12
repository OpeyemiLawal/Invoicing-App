import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        outline: "text-foreground",
        muted: "border-transparent bg-muted text-muted-foreground",
        info: "border-[#cfd4f1] bg-[#eef0fb] text-[#26309a]",
        warning: "border-[#f1dfa6] bg-[#fdf6e0] text-[#7a5800]",
        success: "border-[#bfe0cf] bg-[#ebf6f0] text-[#17603f]",
        brand: "border-transparent bg-accent text-accent-foreground",
        destructive: "border-[#f0c9c5] bg-[#fcefed] text-[#a3302a]",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
