package ddc

import (
	"context"
	"sync"
	"time"
)

// Coalescer merges rapid writes to the same (bus, code): while a write is in
// flight, newer requests replace the pending value instead of queueing. Every
// caller is released when a write that covers its request completes.
type Coalescer struct {
	write   func(ctx context.Context, bus, code, value int) error
	timeout time.Duration
	mu      sync.Mutex
	slots   map[[2]int]*slot
}

type slot struct {
	running bool
	pending *pendingWrite
}

type pendingWrite struct {
	value   int
	waiters []chan error
}

func NewCoalescer(write func(ctx context.Context, bus, code, value int) error) *Coalescer {
	return &Coalescer{write: write, timeout: 20 * time.Second, slots: map[[2]int]*slot{}}
}

// Set schedules value for (bus, code) and waits until it, or a newer value, is written.
func (c *Coalescer) Set(ctx context.Context, bus, code, value int) error {
	k := [2]int{bus, code}
	ch := make(chan error, 1)

	c.mu.Lock()
	s := c.slots[k]
	if s == nil {
		s = &slot{}
		c.slots[k] = s
	}
	if s.pending == nil {
		s.pending = &pendingWrite{}
	}
	s.pending.value = value
	s.pending.waiters = append(s.pending.waiters, ch)
	if !s.running {
		s.running = true
		go c.loop(k, s)
	}
	c.mu.Unlock()

	select {
	case err := <-ch:
		return err
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (c *Coalescer) loop(k [2]int, s *slot) {
	for {
		c.mu.Lock()
		p := s.pending
		if p == nil {
			s.running = false
			delete(c.slots, k)
			c.mu.Unlock()
			return
		}
		s.pending = nil
		c.mu.Unlock()

		ctx, cancel := context.WithTimeout(context.Background(), c.timeout)
		err := c.write(ctx, k[0], k[1], p.value)
		cancel()
		for _, w := range p.waiters {
			w <- err
		}
	}
}
