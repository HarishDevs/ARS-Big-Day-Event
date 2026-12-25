import { Body, Controller, Get, HttpCode, Post, Query, Req } from '@nestjs/common';
import { pageSchema, stockAddSchema, stockCountSchema, stockTransferSchema } from '@bigday/validation';
import type { Request } from 'express';
import { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { InventoryService } from './inventory.service.js';

const paging = pageSchema.extend({ campaignId: z.uuid().optional(), dealerId: z.uuid().optional(), giftId: z.uuid().optional() });
const listSchema = paging.extend({ search: z.string().trim().max(100).default(''), stock: z.enum(['IN', 'OUT']).optional() });
const ledgerSchema = paging.extend({ type: z.enum(['ALLOCATE', 'RECEIVE', 'ADJUST', 'TRANSFER_IN', 'TRANSFER_OUT', 'RESERVE', 'ISSUE', 'RELEASE']).optional() });

@Controller('admin/inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @RequirePermission('inventory.view') @Get()
  list(@Admin() admin: AdminAccess, @Query(new ZodPipe(listSchema)) q: z.output<typeof listSchema>) { return this.inventory.list(admin, q); }
  @RequirePermission('inventory.view') @Get('ledger')
  ledger(@Admin() admin: AdminAccess, @Query(new ZodPipe(ledgerSchema)) q: z.output<typeof ledgerSchema>) { return this.inventory.ledger(admin, q); }
  @RequirePermission('inventory.manage') @Get('check')
  check(@Admin() admin: AdminAccess) { return this.inventory.check(admin); }

  @RequirePermission('inventory.manage') @Post('add') @HttpCode(200)
  add(@Body(new ZodPipe(stockAddSchema)) body: z.output<typeof stockAddSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.inventory.add(body, admin, req); }
  @RequirePermission('inventory.manage') @Post('count') @HttpCode(200)
  count(@Body(new ZodPipe(stockCountSchema)) body: z.output<typeof stockCountSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.inventory.count(body, admin, req); }
  @RequirePermission('inventory.transfer') @Post('transfers') @HttpCode(200)
  transfer(@Body(new ZodPipe(stockTransferSchema)) body: z.output<typeof stockTransferSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.inventory.transfer(body, admin, req); }
}
