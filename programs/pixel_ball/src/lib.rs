use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

declare_id!("PixBa11111111111111111111111111111111111111");

#[program]
pub mod pixel_ball {
    use super::*;

    /// Initialize the token with creator fee settings
    pub fn initialize(
        ctx: Context<Initialize>,
        creator_fee_bps: u16,           // Basis points (e.g., 500 = 5%)
        liquidity_threshold: u64,       // Minimum SOL for pool operations
        burn_trigger_bps: u16,          // Volatility trigger for burns
    ) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.authority = ctx.accounts.authority.key();
        config.creator_fee_bps = creator_fee_bps;
        config.liquidity_threshold = liquidity_threshold;
        config.burn_trigger_bps = burn_trigger_bps;
        config.is_active = true;
        config.total_fees_collected = 0;
        config.total_liquidity_injected = 0;
        config.epoch = 0;

        emit!(ConfigInitialized {
            authority: config.authority,
            creator_fee_bps,
            liquidity_threshold,
        });

        Ok(())
    }

    /// Process token transfer with automatic fee collection and redistribution
    pub fn transfer_with_fee(
        ctx: Context<TransferWithFee>,
        amount: u64,
    ) -> Result<()> {
        require!(amount > 0, PixelBallError::InvalidAmount);
        require!(ctx.accounts.config.is_active, PixelBallError::ProtocolInactive);

        // Calculate creator fee
        let fee_amount = calculate_fee(amount, ctx.accounts.config.creator_fee_bps);
        let transfer_amount = amount.checked_sub(fee_amount).ok_or(PixelBallError::ArithmeticOverflow)?;

        // Transfer tokens to recipient (amount minus fee)
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.from.to_account_info(),
                    to: ctx.accounts.to.to_account_info(),
                    authority: ctx.accounts.authority.to_account_info(),
                },
            ),
            transfer_amount,
        )?;

        // Transfer fee to fee collection account
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.from.to_account_info(),
                    to: ctx.accounts.fee_vault.to_account_info(),
                    authority: ctx.accounts.authority.to_account_info(),
                },
            ),
            fee_amount,
        )?;

        // Update fee tracking
        ctx.accounts.config.total_fees_collected = ctx.accounts.config.total_fees_collected
            .checked_add(fee_amount)
            .ok_or(PixelBallError::ArithmeticOverflow)?;

        // Emit event for off-chain monitoring
        emit!(FeeCollected {
            amount: fee_amount,
            timestamp: Clock::get()?.unix_timestamp,
            total_fees: ctx.accounts.config.total_fees_collected,
        });

        Ok(())
    }

    /// Redistribute accumulated fees as liquidity to the pool
    pub fn redistribute_liquidity(
        ctx: Context<RedistributeLiquidity>,
    ) -> Result<()> {
        let config = &mut ctx.accounts.config;
        require!(config.is_active, PixelBallError::ProtocolInactive);

        // Calculate liquidity allocation
        // 60% to liquidity pool, 30% to stabilization reserve, 10% to operations
        let available_fees = get_fee_vault_balance(&ctx.accounts.fee_vault)?;
        require!(available_fees > 0, PixelBallError::InsufficientFees);

        let liquidity_allocation = (available_fees * 60) / 100;
        let stabilization_reserve = (available_fees * 30) / 100;
        let operations_fee = available_fees - liquidity_allocation - stabilization_reserve;

        // Transfer liquidity allocation to AMM contract
        // (In production, this would integrate with Orca/Raydium)
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.fee_vault.to_account_info(),
                    to: ctx.accounts.liquidity_pool.to_account_info(),
                    authority: ctx.accounts.fee_vault_authority.to_account_info(),
                },
            ),
            liquidity_allocation,
        )?;

        // Track operations fee
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.fee_vault.to_account_info(),
                    to: ctx.accounts.operations_wallet.to_account_info(),
                    authority: ctx.accounts.fee_vault_authority.to_account_info(),
                },
            ),
            operations_fee,
        )?;

        // Update redistribution tracking
        config.total_liquidity_injected = config.total_liquidity_injected
            .checked_add(liquidity_allocation)
            .ok_or(PixelBallError::ArithmeticOverflow)?;
        config.epoch = config.epoch.checked_add(1).ok_or(PixelBallError::ArithmeticOverflow)?;

        emit!(LiquidityRedistributed {
            liquidity_amount: liquidity_allocation,
            stabilization_reserve,
            operations_fee,
            epoch: config.epoch,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    /// Trigger deflationary burn during volatility spikes
    pub fn trigger_volatility_burn(
        ctx: Context<VolatilityBurn>,
        current_price: u64,
        previous_price: u64,
    ) -> Result<()> {
        require!(ctx.accounts.config.is_active, PixelBallError::ProtocolInactive);

        // Calculate price volatility percentage
        let volatility = calculate_volatility(current_price, previous_price);
        let burn_trigger = ctx.accounts.config.burn_trigger_bps;

        require!(volatility > burn_trigger, PixelBallError::InsufficientVolatility);

        // Burn tokens from stabilization reserve to create scarcity
        let burn_amount = get_stabilization_reserve_balance(&ctx.accounts.stabilization_reserve)?;
        let burn_portion = (burn_amount * volatility) / 10000; // Scale by volatility

        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                token::Burn {
                    mint: ctx.accounts.mint.to_account_info(),
                    from: ctx.accounts.stabilization_reserve.to_account_info(),
                    authority: ctx.accounts.reserve_authority.to_account_info(),
                },
            ),
            burn_portion,
        )?;

        emit!(VolatilityBurnTriggered {
            burn_amount: burn_portion,
            volatility_bps: volatility,
            timestamp: Clock::get()?.unix_timestamp,
        });

        Ok(())
    }

    /// Update configuration (only callable by protocol authority)
    pub fn update_config(
        ctx: Context<UpdateConfig>,
        new_fee_bps: Option<u16>,
        new_burn_trigger: Option<u16>,
        new_active_status: Option<bool>,
    ) -> Result<()> {
        let config = &mut ctx.accounts.config;

        if let Some(fee_bps) = new_fee_bps {
            require!(fee_bps <= 1000, PixelBallError::InvalidFeeAmount); // Max 10%
            config.creator_fee_bps = fee_bps;
        }

        if let Some(burn_trigger) = new_burn_trigger {
            config.burn_trigger_bps = burn_trigger;
        }

        if let Some(active) = new_active_status {
            config.is_active = active;
        }

        emit!(ConfigUpdated {
            creator_fee_bps: config.creator_fee_bps,
            burn_trigger_bps: config.burn_trigger_bps,
            is_active: config.is_active,
        });

        Ok(())
    }

    /// Query current statistics (view-only)
    pub fn get_stats(ctx: Context<GetStats>) -> Result<ProtocolStats> {
        let config = &ctx.accounts.config;
        let fee_vault_balance = get_fee_vault_balance(&ctx.accounts.fee_vault)?;

        Ok(ProtocolStats {
            total_fees_collected: config.total_fees_collected,
            total_liquidity_injected: config.total_liquidity_injected,
            pending_fees: fee_vault_balance,
            current_epoch: config.epoch,
            is_active: config.is_active,
        })
    }
}

// ==================== ACCOUNTS ====================

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(init, payer = payer, space = 8 + ProtocolConfig::INIT_SPACE)]
    pub config: Account<'info, ProtocolConfig>,
    pub authority: Signer<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct TransferWithFee<'info> {
    #[account(mut)]
    pub from: Account<'info, TokenAccount>,
    #[account(mut)]
    pub to: Account<'info, TokenAccount>,
    #[account(mut)]
    pub fee_vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub config: Account<'info, ProtocolConfig>,
    pub authority: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct RedistributeLiquidity<'info> {
    #[account(mut)]
    pub fee_vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub liquidity_pool: Account<'info, TokenAccount>,
    #[account(mut)]
    pub stabilization_reserve: Account<'info, TokenAccount>,
    #[account(mut)]
    pub operations_wallet: Account<'info, TokenAccount>,
    #[account(mut)]
    pub config: Account<'info, ProtocolConfig>,
    pub fee_vault_authority: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct VolatilityBurn<'info> {
    pub mint: Account<'info, anchor_spl::token::Mint>,
    #[account(mut)]
    pub stabilization_reserve: Account<'info, TokenAccount>,
    #[account(mut)]
    pub config: Account<'info, ProtocolConfig>,
    pub reserve_authority: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    #[account(mut, constraint = config.authority == authority.key())]
    pub config: Account<'info, ProtocolConfig>,
    pub authority: Signer<'info>,
}

#[derive(Accounts)]
pub struct GetStats<'info> {
    pub config: Account<'info, ProtocolConfig>,
    pub fee_vault: Account<'info, TokenAccount>,
}

// ==================== ACCOUNT DATA ====================

#[account]
pub struct ProtocolConfig {
    pub authority: Pubkey,
    pub creator_fee_bps: u16,           // Basis points
    pub liquidity_threshold: u64,        // Minimum SOL
    pub burn_trigger_bps: u16,          // Volatility threshold
    pub is_active: bool,
    pub total_fees_collected: u64,
    pub total_liquidity_injected: u64,
    pub epoch: u64,
}

impl ProtocolConfig {
    const INIT_SPACE: usize = 32 + 2 + 8 + 2 + 1 + 8 + 8 + 8;
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct ProtocolStats {
    pub total_fees_collected: u64,
    pub total_liquidity_injected: u64,
    pub pending_fees: u64,
    pub current_epoch: u64,
    pub is_active: bool,
}

// ==================== EVENTS ====================

#[event]
pub struct ConfigInitialized {
    pub authority: Pubkey,
    pub creator_fee_bps: u16,
    pub liquidity_threshold: u64,
}

#[event]
pub struct FeeCollected {
    pub amount: u64,
    pub timestamp: i64,
    pub total_fees: u64,
}

#[event]
pub struct LiquidityRedistributed {
    pub liquidity_amount: u64,
    pub stabilization_reserve: u64,
    pub operations_fee: u64,
    pub epoch: u64,
    pub timestamp: i64,
}

#[event]
pub struct VolatilityBurnTriggered {
    pub burn_amount: u64,
    pub volatility_bps: u16,
    pub timestamp: i64,
}

#[event]
pub struct ConfigUpdated {
    pub creator_fee_bps: u16,
    pub burn_trigger_bps: u16,
    pub is_active: bool,
}

// ==================== ERRORS ====================

#[error_code]
pub enum PixelBallError {
    #[msg("Invalid amount")]
    InvalidAmount,
    #[msg("Invalid fee amount")]
    InvalidFeeAmount,
    #[msg("Arithmetic overflow")]
    ArithmeticOverflow,
    #[msg("Protocol is inactive")]
    ProtocolInactive,
    #[msg("Insufficient fees for redistribution")]
    InsufficientFees,
    #[msg("Insufficient volatility to trigger burn")]
    InsufficientVolatility,
    #[msg("Unauthorized")]
    Unauthorized,
}

// ==================== HELPER FUNCTIONS ====================

/// Calculate creator fee based on amount and fee rate
fn calculate_fee(amount: u64, fee_bps: u16) -> u64 {
    ((amount as u128) * (fee_bps as u128) / 10000) as u64
}

/// Calculate price volatility in basis points
fn calculate_volatility(current: u64, previous: u64) -> u16 {
    if previous == 0 {
        return 0;
    }

    let change = if current > previous {
        current - previous
    } else {
        previous - current
    };

    ((change as u128) * 10000 / (previous as u128)) as u16
}

/// Get fee vault balance (helper for state queries)
fn get_fee_vault_balance(fee_vault: &Account<TokenAccount>) -> Result<u64> {
    Ok(fee_vault.amount)
}

/// Get stabilization reserve balance (helper for state queries)
fn get_stabilization_reserve_balance(reserve: &Account<TokenAccount>) -> Result<u64> {
    Ok(reserve.amount)
}
