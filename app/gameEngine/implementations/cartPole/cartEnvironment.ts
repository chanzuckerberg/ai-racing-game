/**
 * The code in this file is largely based on the implementation at
 * https://github.com/tensorflow/tfjs-examples/tree/master/cart-pole,
 * which has the following license:
 *
 * Copyright 2018 Google LLC. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {GetPart} from '../../../utils/miscUtils';
import {nullThrows} from '../../../utils/typeUtils';
import {createElem} from '../../../utils/uiUtils';
import type {GameEnvironment, GameScenario} from '../../gameEngineApi';
import type {CartPoleParts} from '../cartPoleEngine';

// The duration of one game tick in ms. 20 FPS
export const TICK_DURATION = 1000 / 20;

export type CartInput = number;

export type CartState = {
  x: number;
  xDot: number;
  theta: number;
  thetaDot: number;
  elapsedTicks: number;
  isDone: boolean;
  previousState?: CartState;
};

export class CartScenario implements GameScenario {
  gravity = 9.8;
  massCart = 1.0;
  massPole = 0.1;
  totalMass = this.massCart + this.massPole;
  cartWidth = 0.2;
  cartHeight = 0.1;
  length = 0.5;
  poleMoment = this.massPole * this.length;
  forceMag = 10.0;
  tau = 0.02; // Seconds between state updates.

  // Threshold values, beyond which a simulation will be marked as failed.
  xThreshold = 2.4;
  thetaThreshold = (12 / 360) * 2 * Math.PI;

  htmlElem: HTMLCanvasElement;
  constructor(private state: CartState) {
    this.htmlElem = createElem(null, 'canvas');
    this.htmlElem.setAttribute('id', 'cart-pole-canvas');
    this.htmlElem.setAttribute('height', '150px');
    this.htmlElem.setAttribute('width', '500px');
    this.htmlElem.onclick = () => {
      this.state = getRandomState();
      this.renderUi();
    };
  }

  getState() {
    return this.state;
  }

  toJson() {
    return this.state;
  }

  isPlayable() {
    return true;
  }

  renderUi() {
    return this.renderUiState(this.state);
  }

  renderUiState(state: CartState) {
    const canvas = this.htmlElem;
    if (!canvas.style.display) {
      canvas.style.display = 'block';
    }
    const X_MIN = -this.xThreshold;
    const X_MAX = this.xThreshold;
    const xRange = X_MAX - X_MIN;
    const scale = canvas.width / xRange;

    const context = nullThrows(canvas.getContext('2d'));
    context.clearRect(0, 0, canvas.width, canvas.height);
    const halfW = canvas.width / 2;

    // Draw the cart.
    const railY = canvas.height * 0.8;
    const cartW = this.cartWidth * scale;
    const cartH = this.cartHeight * scale;

    const cartX = state.x * scale + halfW;

    context.beginPath();
    context.strokeStyle = '#f0f0f0';
    context.lineWidth = 2;
    context.rect(cartX - cartW / 2, railY - cartH / 2, cartW, cartH);
    context.stroke();

    // Draw the wheels under the cart.
    const wheelRadius = cartH / 4;
    for (const offsetX of [-1, 1]) {
      context.beginPath();
      context.lineWidth = 2;
      context.arc(
        cartX - (cartW / 4) * offsetX,
        railY + cartH / 2 + wheelRadius,
        wheelRadius,
        0,
        2 * Math.PI,
      );
      context.stroke();
    }

    // Draw the pole.
    const angle = state.theta + Math.PI / 2;
    const poleTopX = halfW + scale * (state.x - Math.cos(angle) * this.length);
    const poleTopY =
      railY - scale * (this.cartHeight / 2 + Math.sin(angle) * this.length);
    context.beginPath();
    context.strokeStyle = '#ffa500';
    context.lineWidth = 6;
    context.moveTo(cartX, railY - cartH / 2);
    context.lineTo(poleTopX, poleTopY);
    context.stroke();

    // Draw the ground.
    const groundY = railY + cartH / 2 + wheelRadius * 2;
    context.beginPath();
    context.strokeStyle = '#f0f0f0';
    context.lineWidth = 1;
    context.moveTo(0, groundY);
    context.lineTo(canvas.width, groundY);
    context.stroke();

    const nDivisions = 40;
    for (let i = 0; i < nDivisions; ++i) {
      const x0 = (canvas.width / nDivisions) * i;
      const x1 = x0 + canvas.width / nDivisions / 2;
      const y0 = groundY + canvas.width / nDivisions / 2;
      const y1 = groundY;
      context.beginPath();
      context.moveTo(x0, y0);
      context.lineTo(x1, y1);
      context.stroke();
    }

    // Draw the left and right limits.
    const limitTopY = groundY - canvas.height / 2;
    context.beginPath();
    context.strokeStyle = '#ff0000';
    context.lineWidth = 2;
    context.moveTo(1, groundY);
    context.lineTo(1, limitTopY);
    context.stroke();
    context.beginPath();
    context.moveTo(canvas.width - 1, groundY);
    context.lineTo(canvas.width - 1, limitTopY);
    context.stroke();

    return canvas;
  }
}

export function getLastSuccessfulOutcome(gameState: CartState): CartState {
  return gameState.previousState != null && gameState.isDone
    ? gameState.previousState
    : gameState;
}

/**
 * Cart-pole system simulator.
 *
 * In the control-theory sense, there are four state variables in this system:
 *
 *   - x: The 1D location of the cart.
 *   - xDot: The velocity of the cart.
 *   - theta: The angle of the pole (in radians). A value of 0 corresponds to
 *     a vertical position.
 *   - thetaDot: The angular velocity of the pole.
 *
 * The system is controlled through a single action:
 *
 *   - leftward or rightward force.
 */
export class CartEnvironment implements GameEnvironment<CartPoleParts> {
  state: CartState;

  /**
   * Constructor of CartPole.
   */
  constructor(private scenario: GetPart<CartPoleParts, 'scenario'>) {
    this.state = {...scenario.getState()};
  }

  getScenario(): GetPart<CartPoleParts, 'scenario'> {
    return this.scenario;
  }

  getState() {
    return this.state;
  }

  getLastValidState() {
    return this.state;
  }

  /**
   * Set the state of the cart-pole system randomly.
   */
  setRandomState() {
    this.state = getRandomState();
  }

  step(input: CartInput) {
    this.update(input);
    return this.state;
  }

  /**
   * Update the cart-pole system using an action.
   * @param {number} action Only the sign of `action` matters.
   *   A value > 0 leads to a rightward force of a fixed magnitude.
   *   A value <= 0 leads to a leftward force of the same fixed magnitude.
   */
  update(action: number) {
    const state = this.state;
    if (state.isDone) {
      return true;
    }
    const scenario = this.scenario;
    const force = action > 0 ? scenario.forceMag : -scenario.forceMag;

    const cosTheta = Math.cos(state.theta);
    const sinTheta = Math.sin(state.theta);

    const temp =
      (force +
        scenario.poleMoment * state.thetaDot * state.thetaDot * sinTheta) /
      scenario.totalMass;
    const thetaAcc =
      (scenario.gravity * sinTheta - cosTheta * temp) /
      (scenario.length *
        (4 / 3 -
          (scenario.massPole * cosTheta * cosTheta) / scenario.totalMass));
    const xAcc =
      temp - (scenario.poleMoment * thetaAcc * cosTheta) / scenario.totalMass;

    // Update the four state variables, using Euler's method.
    state.x += scenario.tau * state.xDot;
    state.xDot += scenario.tau * xAcc;
    state.theta += scenario.tau * state.thetaDot;
    state.thetaDot += scenario.tau * thetaAcc;
    state.elapsedTicks += 1;
    state.isDone = this.isDone();

    return state.isDone;
  }

  /**
   * Determine whether this simulation is done.
   *
   * A simulation is done when `x` (position of the cart) goes out of bound
   * or when `theta` (angle of the pole) goes out of bound.
   *
   * @returns {bool} Whether the simulation is done.
   */
  isDone() {
    const scenario = this.scenario;
    const state = this.state;
    return (
      state.x < -scenario.xThreshold ||
      state.x > scenario.xThreshold ||
      state.theta < -scenario.thetaThreshold ||
      state.theta > scenario.thetaThreshold
    );
  }

  renderUiState() {
    return this.scenario.renderUiState(this.state);
  }

  clearUiState() {}
}

/**
 * Set the state of the cart-pole system randomly.
 */
export function getRandomState() {
  return {
    // The control-theory state variables of the cart-pole system.
    // Cart position, meters.
    x: Math.random() - 0.5,
    // Cart velocity.
    xDot: (Math.random() - 0.5) * 1,
    // Pole angle, radians.
    theta: (Math.random() - 0.5) * 2 * ((6 / 360) * 2 * Math.PI),
    // Pole angle velocity.
    thetaDot: (Math.random() - 0.5) * 0.5,
    elapsedTicks: 0,
    isDone: false,
  };
}
