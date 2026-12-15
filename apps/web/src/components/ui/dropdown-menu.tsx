import { DropdownMenu as MenuPrimitive } from 'radix-ui'
import type * as React from 'react'
import { MoreHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'

const DropdownMenu = MenuPrimitive.Root
const DropdownMenuTrigger = MenuPrimitive.Trigger

/** A menu's ⋯ button, named for what its menu is about */
function DropdownMenuMore({
  label,
  disabled,
}: {
  label: string
  disabled?: boolean
}) {
  return (
    <DropdownMenuTrigger asChild>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={label}
        disabled={disabled}
      >
        <MoreHorizontal />
      </Button>
    </DropdownMenuTrigger>
  )
}

function DropdownMenuContent({
  className,
  align = 'end',
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Content>) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content
        align={align}
        sideOffset={4}
        collisionPadding={8}
        className={cn(
          'motion-pop z-50 min-w-48 rounded-xl bg-popover p-1 text-popover-foreground shadow-float ring-1 ring-border',
          className
        )}
        {...props}
      />
    </MenuPrimitive.Portal>
  )
}

function DropdownMenuItem({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Item>) {
  return (
    <MenuPrimitive.Item
      className={cn(
        "flex min-h-8 cursor-default items-center gap-2 rounded-lg px-2.5 py-1.5 text-body outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg:not([class*='text-'])]:text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Separator>) {
  return (
    <MenuPrimitive.Separator
      className={cn('mx-1.5 my-1 h-px bg-border', className)}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuMore,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
}
