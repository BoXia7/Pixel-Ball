# Contributing to Pixel Ball 🔴

Thank you for your interest in contributing to Pixel Ball! We believe in the power of community-driven development and welcome contributions from developers, marketers, designers, and enthusiasts alike.

## Code of Conduct

We are committed to providing a welcoming and harassment-free environment. All contributors must agree to our Code of Conduct:

- **Be respectful**: Treat all community members with respect
- **Be inclusive**: Welcome people of all backgrounds and experience levels
- **Be constructive**: Provide helpful feedback and suggestions
- **No discrimination**: We do not tolerate discrimination based on race, gender, identity, or any other characteristic

## How to Contribute

### 1. Reporting Bugs

Found a bug? Please report it! Here's how:

1. **Check existing issues** to avoid duplicates
2. **Create a new issue** with:
   - Clear, descriptive title
   - Detailed description of the bug
   - Steps to reproduce
   - Expected vs. actual behavior
   - Environment details (OS, Node version, Solana version)
   - Screenshots or error logs if applicable

### 2. Suggesting Features

Have an idea to improve Pixel Ball? We'd love to hear it!

1. **Check existing discussions** for similar proposals
2. **Create a new issue** labeled `enhancement` with:
   - Clear feature description
   - Use cases and benefits
   - Potential implementation approach
   - Examples or mockups if applicable

Example feature request:
```
Title: Add dynamic fee adjustment based on TVL

Description:
Propose implementing algorithmic fee adjustment to scale
creator fees with total value locked in the liquidity pool.

Benefits:
- More sustainable during bear markets
- Higher incentives during bull runs
- Organic price discovery mechanism
```

### 3. Submitting Code

#### Prerequisites
- Node.js 18+ or higher
- Solana CLI tools
- Rust 1.70+
- Anchor framework
- Git and GitHub account

#### Development Setup

```bash
# 1. Fork the repository
# (via GitHub UI)

# 2. Clone your fork
git clone https://github.com/YOUR_USERNAME/Pixel-Ball.git
cd Pixel-Ball

# 3. Add upstream remote
git remote add upstream https://github.com/BoXia7/Pixel-Ball.git

# 4. Create a feature branch
git checkout -b feature/your-feature-name

# 5. Install dependencies
npm install

# 6. Build and test
npm run build
npm test
```

#### Coding Standards

**Rust (Smart Contracts)**
- Follow Anchor best practices
- Include comprehensive error handling
- Add event emissions for all state changes
- Document complex logic with comments
- Test all instructions thoroughly

```rust
// Good: Clear, documented function
/// Transfer tokens with automatic fee collection
/// 
/// # Arguments
/// * `amount` - Token amount to transfer
/// 
/// # Errors
/// * Returns `InvalidAmount` if amount is zero
pub fn transfer_with_fee(ctx: Context<TransferWithFee>, amount: u64) -> Result<()> {
    require!(amount > 0, PixelBallError::InvalidAmount);
    // Implementation...
    Ok(())
}
```

**TypeScript**
- Use Decimal.js for precise calculations
- Aim for >80% test coverage
- Include JSDoc comments for public functions
- Use strict typing (no `any`)
- Follow Prettier formatting

```typescript
/**
 * Calculate creator fee on transaction amount
 * @param amount - Transaction amount in lamports
 * @returns Creator fee as Decimal for precision
 */
export function calculateCreatorFee(
  amount: Decimal | number,
  feeBps: number
): Decimal {
  return new Decimal(amount).times(feeBps).dividedBy(10000);
}
```

#### Git Workflow

```bash
# 1. Make your changes
# (create meaningful commits)
git add src/marketMaking.ts
git commit -m "fix: improve fee precision in batch calculations"

# 2. Keep updated with upstream
git pull upstream main

# 3. Push to your fork
git push origin feature/your-feature-name

# 4. Create Pull Request on GitHub
```

**Commit Message Format**
```
<type>: <short description>

<optional body explaining the why and what>

<optional footer with references>
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`

Examples:
```
feat: add dynamic fee adjustment mechanism
fix: correct volatility calculation in edge cases
docs: update marketmaking documentation
test: increase fee calculation test coverage to 95%
```

#### Pull Request Process

1. **Update main branch**
   ```bash
   git fetch upstream
   git rebase upstream/main
   ```

2. **Ensure tests pass**
   ```bash
   npm run lint
   npm run typecheck
   npm test
   ```

3. **Create descriptive PR**
   - Clear title and description
   - Reference related issues (#123)
   - Explain the "why" behind changes
   - Include testing instructions if applicable

   ```markdown
   ## Description
   Fixes automatic volatility-triggered burn mechanism to handle edge cases
   with extreme price movements.

   ## Changes
   - Added bounds checking for calcVolatility()
   - Improved precision in burn amount calculations
   - Added comprehensive test suite

   ## Related Issues
   Fixes #456
   Relates to #389

   ## Testing
   - [x] Unit tests pass
   - [x] Integration tests pass
   - [x] Manual testing on devnet completed
   ```

4. **Respond to feedback**
   - Address reviewer comments
   - Push additional commits (no force-push)
   - Re-request review when ready

### 4. Documentation

Help improve our docs! We need contributions in:

- **README updates**: Clarifications, examples, tutorials
- **Inline code comments**: Explain complex logic
- **API documentation**: JSDoc/Rust doc examples
- **Architecture guides**: Design decisions and tradeoffs
- **FAQs**: Common questions and solutions

### 5. Community & Outreach

No code? No problem! Help by:

- **Content creation**: Write blog posts, tutorials, threads about Pixel Ball
- **Community management**: Engage in Discord, answer questions
- **Marketing**: Share on social media, create graphics
- **Testing**: Run on testnet, report findings
- **Translations**: Localize documentation

## Areas We Need Help With

### High Priority
- [ ] Performance optimization for fee collection
- [ ] Advanced marketmaking strategies (AMM integration)
- [ ] Comprehensive security audit
- [ ] Mainnet readiness testing
- [ ] Documentation expansion

### Medium Priority
- [ ] Community governance framework
- [ ] Portfolio analytics tools
- [ ] Mobile app/wallet integration
- [ ] Educational content
- [ ] Ecosystem partnerships

### Good First Issues
Look for issues tagged `good first issue` — these are perfect for newcomers and come with extra guidance.

## Review Process

Our review process ensures quality and security:

1. **Automated checks**
   - Linting passes
   - Tests pass (>80% coverage)
   - No security vulnerabilities

2. **Code review** (1-2 maintainers)
   - Architecture alignment
   - Code quality and standards
   - Testing adequacy
   - Documentation

3. **Merge**
   - Rebase and merge to main
   - Auto-deployment (if applicable)
   - Update CHANGELOG

## Recognition

We celebrate contributors! You'll receive:
- Recognition in CONTRIBUTORS.md
- Mention in release notes
- Community spotlight in Discord
- Potential grant funding for substantial work

## Questions?

- **GitHub Discussions**: Ask questions in our discussions tab
- **Discord**: Join our community server
- **Issues**: Use for bug reports and feature requests
- **Email**: contact@pixelball.sol (for sensitive security issues)

## License

By contributing, you agree that your contributions will be licensed under the same MIT License as the project.

---

**Thank you for making Pixel Ball better!** 🚀

Together, we're building the future of self-marketmaking tokens on Solana.
